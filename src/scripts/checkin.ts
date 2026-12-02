// Staff check-in page. The staff key is kept in this device's localStorage so each scanned QR
// (which opens a new tab at /checkin/#<code>) is confirmed without signing in again.
// The guest code is removed from the address bar as soon as it is read.
// A group member's card adds their member id (`#<code>.<id>`), so that person is recorded; a
// group QR without it shows the group's people (listed members, or the names typed on the
// group RSVP) in a searchable dropdown to choose from.
import type { CheckInParty, StaffMember } from '../lib/contracts';

const KEY = 'wedding-staff-key';
const HASH = /^([A-Za-z0-9_-]{32,64}|[a-z0-9]{10})(?:\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?$/i;

type Target = { code: string; memberId?: string } | { partyId: string; memberId?: string };

const storage = {
  get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: (value: string) => { try { localStorage.setItem(KEY, value); } catch { /* kept for this page only */ } },
  clear: () => { try { localStorage.removeItem(KEY); } catch { /* nothing stored */ } },
};

class StaffError extends Error {}

export function initCheckIn() {
  const root = document.querySelector<HTMLElement>('[data-checkin]');
  if (!root) return;
  const $ = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const login = $<HTMLFormElement>('[data-staff-login]');
  const loginStatus = $<HTMLElement>('[data-login-status]');
  const staff = $<HTMLElement>('[data-staff]');
  const result = $<HTMLElement>('[data-result]');
  const status = $<HTMLElement>('[data-checkin-status]');
  const search = $<HTMLFormElement>('[data-search]');
  const searchStatus = $<HTMLElement>('[data-search-status]');
  const hits = $<HTMLUListElement>('[data-search-results]');
  const time = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short', timeZone: root.dataset.timeZone });

  const memberBox = $<HTMLElement>('[data-result-members]');
  const filter = $<HTMLInputElement>('[data-member-filter]');
  const options = $<HTMLUListElement>('[data-result-member-list]');
  const emptyNote = $<HTMLElement>('[data-member-empty]');
  const chosen = $<HTMLElement>('[data-member-chosen]');
  const chosenName = $<HTMLElement>('[data-member-chosen-name]');
  const chosenMeta = $<HTMLElement>('[data-member-chosen-meta]');
  const chosenButton = $<HTMLButtonElement>('[data-member-checkin]');

  let key = storage.get();
  let pending: Target | null = null;
  const fromHash = location.hash.slice(1);
  if (fromHash) history.replaceState(null, '', location.pathname);
  const match = HASH.exec(fromHash);
  if (match) pending = match[2] ? { code: match[1]!, memberId: match[2] } : { code: match[1]! };

  async function call<T>(body: object, staffKey = key): Promise<T> {
    let response: Response;
    try {
      response = await fetch('/api/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Staff-Key': staffKey ?? '' },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error('Koneksi terputus. Periksa internet lalu coba lagi.');
    }
    const data = await response.json().catch(() => null) as ({ error?: { message?: string } } & T) | null;
    if (response.status === 401 && data?.error) throw new StaffError(data.error.message ?? 'Kunci petugas salah.');
    if (!response.ok || !data) throw new Error(data?.error?.message ?? 'Terjadi kesalahan. Silakan coba lagi.');
    return data;
  }

  const showLogin = (message = '') => {
    staff.hidden = true;
    login.hidden = false;
    loginStatus.textContent = message;
    $<HTMLInputElement>('#staff-key').focus();
  };
  const showStaff = () => { login.hidden = true; staff.hidden = false; };
  const signedOut = (error: unknown) => {
    if (!(error instanceof StaffError)) return false;
    key = null;
    storage.clear();
    showLogin(`${error.message} Silakan masuk kembali.`);
    return true;
  };

  // A group QR is shared by the whole group: show the group's totals, never "already".
  const rsvpText = (party: CheckInParty) => party.group ? `Grup: ${party.group.responses} konfirmasi, ${party.group.guests} orang hadir`
    : !party.rsvp ? 'Belum konfirmasi'
    : party.rsvp.attendance === 'attending' ? `Hadir, ${party.rsvp.guestCount} orang` : 'Tidak hadir';

  const memberText = (member: StaffMember) => member.checkedInAt ? `Sudah check-in ${time.format(new Date(member.checkedInAt))}`
    : member.attendance === 'attending' ? `Konfirmasi hadir${(member.guestCount ?? 1) > 1 ? `, ${member.guestCount} orang` : ''}`
    : member.attendance === 'declined' ? 'Konfirmasi tidak hadir' : 'Belum konfirmasi';
  const headCount = (member: StaffMember) => `${Math.max(member.guestCount ?? 1, 1)} orang`;

  // A group's people (listed members and names typed on the group RSVP): a searchable
  // dropdown. Staff type part of a name, choose the person, then confirm with Check-in.
  let pickParty: CheckInParty | null = null;
  let picked: StaffMember | null = null;
  let shown: StaffMember[] = [];
  let active = -1;
  const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('id-ID');

  const setOpen = (open: boolean) => {
    options.hidden = !open || !shown.length;
    filter.setAttribute('aria-expanded', String(!options.hidden));
  };
  const setActive = (index: number) => {
    active = index;
    options.querySelectorAll('li').forEach((item, i) => item.classList.toggle('active', i === index));
    const item = index >= 0 ? options.children[index] : null;
    if (item) { filter.setAttribute('aria-activedescendant', item.id); item.scrollIntoView({ block: 'nearest' }); }
    else filter.removeAttribute('aria-activedescendant');
  };
  const choose = (member: StaffMember) => {
    picked = member;
    filter.value = member.name;
    chosenName.textContent = member.name;
    chosenMeta.textContent = memberText(member);
    chosenButton.textContent = member.checkedInAt ? 'Lihat' : 'Check-in';
    chosen.hidden = false;
    renderOptions();
    setOpen(false);
  };
  const renderOptions = () => {
    const people = pickParty?.members ?? [];
    // Showing the chosen name in the field: list everyone again, not only that name.
    const query = picked && filter.value === picked.name ? '' : fold(filter.value.trim());
    shown = people.filter((member) => !query || fold(member.name).includes(query));
    options.replaceChildren(...shown.map((member, i) => {
      const item = document.createElement('li');
      item.id = `member-option-${i}`;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(picked?.id === member.id));
      const label = document.createElement('span');
      label.className = 'hit-name';
      label.textContent = member.name;
      const meta = document.createElement('span');
      meta.className = 'hit-meta';
      meta.textContent = memberText(member);
      label.append(meta);
      item.append(label);
      if (member.checkedInAt) {
        const done = document.createElement('span');
        done.className = 'done';
        done.textContent = '✓';
        done.setAttribute('aria-hidden', 'true');
        item.append(done);
      }
      item.addEventListener('click', () => choose(member));
      return item;
    }));
    emptyNote.hidden = shown.length > 0;
    emptyNote.textContent = people.length
      ? 'Nama tidak ditemukan di grup ini.'
      : 'Belum ada tamu yang mengisi nama melalui tautan grup ini. Kedatangan grup sudah tercatat.';
    filter.disabled = people.length === 0;
    setActive(query && shown.length ? 0 : -1);
  };

  const showMembers = (party: CheckInParty, query = '') => {
    memberBox.hidden = !party.members || Boolean(party.member);
    pickParty = party.members && !party.member ? party : null;
    picked = null;
    chosen.hidden = true;
    filter.value = query;
    renderOptions();
    setOpen(Boolean(pickParty));
  };

  filter.addEventListener('input', () => {
    picked = null;
    chosen.hidden = true;
    renderOptions();
    setOpen(true);
  });
  filter.addEventListener('focus', () => { renderOptions(); setOpen(true); });
  filter.addEventListener('click', () => setOpen(true));
  filter.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (!shown.length) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((active + step + shown.length) % shown.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const member = shown[active] ?? (shown.length === 1 ? shown[0] : undefined);
      if (member) choose(member);
    } else if (event.key === 'Escape' && !options.hidden) {
      event.preventDefault();
      setOpen(false);
    }
  });
  chosenButton.addEventListener('click', async () => {
    if (!pickParty || !picked || chosenButton.disabled) return;
    chosenButton.disabled = true;
    await checkIn({ partyId: pickParty.id, memberId: picked.id });
    chosenButton.disabled = false;
  });

  /** `query`: a name from the staff search, to start the group's name list filtered by it. */
  const showResult = (party: CheckInParty, query = '') => {
    result.hidden = false;
    showMembers(party, query);
    if (party.member) {
      // One group member: their own name, answer and arrival.
      result.dataset.state = party.already ? 'already' : 'ok';
      $<HTMLElement>('[data-result-title]').textContent = party.already ? 'Sudah check-in sebelumnya' : `Selamat datang · ${party.name}`;
      $<HTMLElement>('[data-result-name]').textContent = party.member.name;
      $<HTMLElement>('[data-result-rsvp]').textContent = party.member.attendance === 'attending' ? 'Hadir'
        : party.member.attendance === 'declined' ? 'Tidak hadir' : 'Belum konfirmasi';
      $<HTMLElement>('[data-result-allowance]').textContent = headCount(party.member);
      $<HTMLElement>('[data-result-time]').textContent = party.member.checkedInAt ? time.format(new Date(party.member.checkedInAt)) : '-';
      status.textContent = '';
      result.scrollIntoView({ block: 'start' });
      return;
    }
    if (party.members?.length) {
      // The group's own QR (or a search hit): choose who arrived.
      result.dataset.state = 'ok';
      $<HTMLElement>('[data-result-title]').textContent = 'Undangan grup · pilih nama tamu';
      $<HTMLElement>('[data-result-name]').textContent = party.name;
      $<HTMLElement>('[data-result-rsvp]').textContent = rsvpText(party);
      $<HTMLElement>('[data-result-allowance]').textContent = `${party.members.length} nama`;
      $<HTMLElement>('[data-result-time]').textContent = `${party.members.filter((m) => m.checkedInAt).length} sudah check-in`;
      status.textContent = '';
      result.scrollIntoView({ block: 'start' });
      return;
    }
    result.dataset.state = party.already ? 'already' : 'ok';
    $<HTMLElement>('[data-result-title]').textContent = party.already ? 'Sudah check-in sebelumnya' : party.group ? 'Selamat datang · Undangan grup' : 'Selamat datang';
    $<HTMLElement>('[data-result-name]').textContent = party.name;
    $<HTMLElement>('[data-result-rsvp]').textContent = rsvpText(party);
    $<HTMLElement>('[data-result-allowance]').textContent = party.group ? `${party.maxGuests} orang per nama` : `${party.maxGuests} orang`;
    $<HTMLElement>('[data-result-time]').textContent = party.checkedInAt
      ? `${party.group ? 'Pertama ' : ''}${time.format(new Date(party.checkedInAt))}` : '-';
    status.textContent = '';
    result.scrollIntoView({ block: 'start' });
  };
  const showError = (message: string) => {
    result.hidden = false;
    result.dataset.state = 'error';
    $<HTMLElement>('[data-result-title]').textContent = 'Tidak berhasil';
    $<HTMLElement>('[data-result-name]').textContent = message;
    memberBox.hidden = true;
    for (const field of ['rsvp', 'allowance', 'time']) $<HTMLElement>(`[data-result-${field}]`).textContent = '-';
  };

  const checkIn = async (body: Target, query = '') => {
    status.textContent = 'Memeriksa…';
    try {
      const { party } = await call<{ party: CheckInParty }>(body);
      showResult(party, query);
      return true;
    } catch (error) {
      if (signedOut(error)) {
        // Confirm this guest right after signing in again.
        if ('code' in body) pending = body;
        status.textContent = '';
        return false;
      }
      status.textContent = '';
      showError(error instanceof Error ? error.message : 'Terjadi kesalahan.');
      return true;
    }
  };

  login.addEventListener('submit', async (event) => {
    event.preventDefault();
    const candidate = new FormData(login).get('key')?.toString().trim() ?? '';
    if (!candidate) return;
    const button = login.querySelector('button')!;
    button.disabled = true;
    loginStatus.textContent = 'Memeriksa…';
    try {
      await call({ ping: true }, candidate);
      key = candidate;
      storage.set(candidate);
      login.reset();
      loginStatus.textContent = '';
      showStaff();
      if (pending) { const target = pending; pending = null; await checkIn(target); }
    } catch (error) {
      loginStatus.textContent = error instanceof Error ? error.message : 'Terjadi kesalahan.';
    } finally {
      button.disabled = false;
    }
  });

  search.addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = new FormData(search).get('query')?.toString().trim() ?? '';
    searchStatus.textContent = 'Mencari…';
    hits.replaceChildren();
    try {
      const { parties } = await call<{ parties: CheckInParty[] }>({ query });
      searchStatus.textContent = parties.length ? '' : 'Tidak ada tamu dengan nama tersebut.';
      hits.append(...parties.map((party) => {
        const item = document.createElement('li');
        const label = document.createElement('span');
        label.className = 'hit-name';
        label.textContent = party.name;
        const meta = document.createElement('span');
        meta.className = 'hit-meta';
        const people = party.members?.length ?? 0;
        meta.textContent = people ? `Grup · ${people} nama` : party.checkedInAt && !party.group ? `Sudah check-in ${time.format(new Date(party.checkedInAt))}` : rsvpText(party);
        label.append(meta);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button';
        button.textContent = people ? 'Pilih nama' : 'Check-in';
        // Found by a person's name in the group: start the group's list filtered by it.
        const person = party.members?.some((member) => member.name.toLowerCase().includes(query.toLowerCase())) ? query : '';
        button.addEventListener('click', async () => {
          button.disabled = true;
          if (await checkIn({ partyId: party.id }, person) && !people) meta.textContent = 'Tercatat';
          button.disabled = false;
        });
        item.append(label, button);
        return item;
      }));
    } catch (error) {
      if (!signedOut(error)) searchStatus.textContent = error instanceof Error ? error.message : 'Terjadi kesalahan.';
    }
  });

  $<HTMLButtonElement>('[data-staff-logout]').addEventListener('click', () => {
    key = null;
    storage.clear();
    result.hidden = true;
    hits.replaceChildren();
    showLogin('Perangkat ini sudah keluar.');
  });

  if (!key) showLogin(pending ? 'Masuk untuk mencatat kedatangan tamu ini.' : '');
  else {
    showStaff();
    if (pending) { const target = pending; pending = null; void checkIn(target); }
  }
}
