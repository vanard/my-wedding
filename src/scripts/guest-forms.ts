// RSVP and wishes. Nothing is requested until the guest scrolls near these sections, so most
// of the invitation never waits for (or depends on) the database.
// - Personal link (?k=<code>): loads the party once, enables both forms.
// - Group link (also ?k=, marked as a group in the database): each person answers for
//   themselves. If the group lists its members, they pick their own name from the list (a name
//   is locked to the first phone that answers for it, and the Entry Access Card QR then
//   carries that person); otherwise they type their name. This browser keeps a random
//   respondent key, so it updates its own answer and retries never add a second one.
// - Without a code: the RSVP section is hidden (invitation.ts), the wish form stays disabled
//   with a note, and approved wishes are still listed.
import { guestCode, rememberMember } from './guest-code';
import type { Party, PublicWish as Wish, Rsvp, WishesPage } from '../lib/contracts';

const OFFLINE = 'Koneksi terputus. Periksa internet Anda lalu coba lagi.';
const FAILED = 'Terjadi kesalahan. Silakan coba lagi beberapa saat lagi.';

/** A failed request: the guest-facing message, and the server's error code when it sent one. */
class RequestError extends Error {
  constructor(message: string, readonly code?: string) { super(message); }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers: { Accept: 'application/json', ...init.headers } });
  } catch {
    throw new RequestError(OFFLINE);
  }
  const body = await response.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
  if (!response.ok) throw new RequestError(body?.error?.message ?? FAILED, body?.error?.code);
  return body as T;
}

/** Runs `callback` once, when `element` comes within about a screen of the viewport. */
function whenNear(element: Element, callback: () => void) {
  if (!('IntersectionObserver' in window)) { callback(); return; }
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); callback(); }
  }, { rootMargin: '800px 0px' });
  observer.observe(element);
}

const RESPONDENT = 'wedding-rsvp-respondent';

/** This browser's key for its own group answer; kept for the page only if storage is blocked. */
function respondentKey(): string {
  try {
    const stored = localStorage.getItem(RESPONDENT);
    if (stored && /^[0-9a-f-]{36}$/i.test(stored)) return stored;
    const created = uuid();
    localStorage.setItem(RESPONDENT, created);
    return created;
  } catch {
    return uuid();
  }
}

function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function initGuestForms() {
  const code = guestCode();
  const auth = code ? { Authorization: `Bearer ${code}` } : null;
  const respondent = code ? respondentKey() : '';
  const rsvpForm = document.querySelector<HTMLFormElement>('[data-rsvp-form]');
  const wishForm = document.querySelector<HTMLFormElement>('[data-wishes-form]');

  // The party is loaded at most once and shared by both forms.
  let partyRequest: Promise<Party> | null = null;
  const loadParty = () => {
    partyRequest ??= request<{ party: Party }>('/api/guest', { headers: { ...auth, 'X-Respondent-Key': respondent } }).then(({ party }) => party);
    partyRequest.catch(() => { partyRequest = null; });
    return partyRequest;
  };

  if (rsvpForm) initRsvp(rsvpForm, code, auth, respondent, loadParty);
  if (wishForm) initWishForm(wishForm, auth, loadParty);
  const wishes = document.querySelector<HTMLElement>('#wishes');
  if (wishes) initWishList(wishes);
}

function initRsvp(form: HTMLFormElement, code: string | null, auth: Record<string, string> | null, respondent: string, loadParty: () => Promise<Party>) {
  const note = form.querySelector<HTMLElement>('[data-rsvp-note]')!;
  const fields = form.querySelector<HTMLFieldSetElement>('[data-rsvp-fields]')!;
  const partyBox = form.querySelector<HTMLElement>('[data-rsvp-party]')!;
  const partyLabel = form.querySelector<HTMLElement>('[data-rsvp-party-label]')!;
  const partyName = form.querySelector<HTMLElement>('[data-rsvp-party-name]')!;
  const groupNote = form.querySelector<HTMLElement>('[data-rsvp-group-note]')!;
  const nameField = form.querySelector<HTMLElement>('[data-rsvp-name-field]')!;
  const nameInput = form.querySelector<HTMLInputElement>('#rsvp-name')!;
  const memberField = form.querySelector<HTMLElement>('[data-rsvp-member-field]')!;
  const memberSelect = form.querySelector<HTMLSelectElement>('#rsvp-member')!;
  const submit = form.querySelector<HTMLButtonElement>('[data-rsvp-submit]')!;
  const retry = form.querySelector<HTMLButtonElement>('[data-rsvp-retry]')!;
  const status = form.querySelector<HTMLElement>('[data-rsvp-status]')!;
  if (!auth) return;

  const attendance = () => form.querySelector<HTMLInputElement>('input[name="attendance"]:checked')?.value;

  // Guests only choose hadir / tidak hadir (the couple's choice). "Hadir" still records a head
  // count for the totals: the whole invitation (its max_guests) on a personal link, and one
  // person per answer on a group link, where each person answers for themselves.
  let group = false;
  let members = false;
  let attendingCount = 1;
  const saved = (rsvp: Rsvp) => {
    const who = group && rsvp.name ? ` atas nama ${rsvp.name}` : '';
    return rsvp.attendance === 'attending'
      ? `Konfirmasi tersimpan${who}: hadir.`
      : `Konfirmasi tersimpan${who}: tidak hadir.`;
  };

  const show = (party: Party) => {
    group = party.group === true;
    partyLabel.textContent = group ? 'Undangan grup' : 'Atas nama';
    partyName.textContent = party.name;
    partyBox.hidden = false;
    groupNote.hidden = !group;
    // A group that lists its members: pick a name instead of typing one.
    members = group && Array.isArray(party.members);
    nameField.hidden = !group || members;
    nameInput.disabled = !group || members;
    nameInput.required = group && !members;
    memberField.hidden = !members;
    memberSelect.disabled = !members;
    memberSelect.required = members;
    if (members) {
      const placeholder = new Option('Pilih nama…', '');
      memberSelect.replaceChildren(placeholder, ...party.members!.map((member) => {
        const option = new Option(member.taken ? `${member.name} (sudah dipilih)` : member.name, member.id);
        option.disabled = member.taken;
        option.dataset.name = member.name;
        return option;
      }));
      const mine = party.members!.find((member) => member.mine);
      memberSelect.value = mine?.id ?? '';
      if (code) rememberMember(code, mine ? { id: mine.id, name: mine.name } : null);
    } else if (group && party.rsvp?.name && !nameInput.value) nameInput.value = party.rsvp.name;
    note.hidden = true;
    retry.hidden = true;
    attendingCount = group ? 1 : party.maxGuests;
    if (party.rsvp) {
      const choice = form.querySelector<HTMLInputElement>(`input[name="attendance"][value="${party.rsvp.attendance}"]`);
      if (choice) choice.checked = true;
      submit.textContent = 'Perbarui konfirmasi';
      status.textContent = saved(party.rsvp);
    }
    fields.disabled = false;
  };

  const load = () => {
    note.hidden = false;
    note.textContent = 'Memuat data undangan…';
    retry.hidden = true;
    loadParty().then(show, (error: Error) => {
      note.textContent = error.message;
      retry.hidden = false;
    });
  };
  retry.addEventListener('click', load);
  whenNear(form, load);

  let pending = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending) return;
    const value = attendance();
    if (!value) { status.textContent = 'Pilih hadir atau tidak hadir.'; return; }
    if (members && !memberSelect.value) { status.textContent = 'Pilih nama Anda.'; memberSelect.focus(); return; }
    if (group && !members && !nameInput.value.trim()) { status.textContent = 'Isi nama Anda.'; nameInput.focus(); return; }
    pending = true;
    submit.disabled = true;
    status.textContent = 'Menyimpan…';
    try {
      const { rsvp } = await request<{ rsvp: Rsvp }>('/api/rsvp', {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attendance: value,
          guestCount: value === 'attending' ? attendingCount : 0,
          ...(members ? { memberId: memberSelect.value, respondentKey: respondent }
            : group ? { name: nameInput.value, respondentKey: respondent } : {}),
        }),
      });
      if (members && code && rsvp.memberId && rsvp.name) rememberMember(code, { id: rsvp.memberId, name: rsvp.name });
      submit.textContent = 'Perbarui konfirmasi';
      const who = group && rsvp.name ? `, ${rsvp.name}` : '';
      status.textContent = rsvp.attendance === 'attending'
        ? `Terima kasih${who}! Kehadiran Anda telah tercatat.`
        : `Terima kasih atas konfirmasinya${who}. Doa Anda sangat berarti bagi kami.`;
    } catch (error) {
      // Choices stay as entered so the guest can simply try again.
      status.textContent = error instanceof Error ? error.message : FAILED;
      // Someone else answered for this name meanwhile: show it as taken.
      if (members && error instanceof RequestError && error.code === 'NAME_TAKEN') {
        const option = memberSelect.selectedOptions[0];
        if (option?.value) { option.disabled = true; option.text = `${option.dataset.name} (sudah dipilih)`; memberSelect.value = ''; }
      }
    } finally {
      pending = false;
      submit.disabled = false;
    }
  });
}

function initWishForm(form: HTMLFormElement, auth: Record<string, string> | null, loadParty: () => Promise<Party>) {
  const note = form.querySelector<HTMLElement>('[data-wishes-note]')!;
  const fields = form.querySelector<HTMLFieldSetElement>('[data-wishes-fields]')!;
  const name = form.querySelector<HTMLInputElement>('#wish-name')!;
  const message = form.querySelector<HTMLTextAreaElement>('#wish-message')!;
  const submit = form.querySelector<HTMLButtonElement>('[data-wishes-submit]')!;
  const status = form.querySelector<HTMLElement>('[data-wishes-status]')!;
  if (!auth) return;

  note.hidden = true;
  fields.disabled = false;
  // Suggest the invitation name (on a group link: the person's own name, if they answered).
  whenNear(form, () => {
    loadParty().then((party) => {
      const suggested = party.group ? party.rsvp?.name : party.name;
      if (!name.value && suggested) name.value = suggested;
    }, () => {});
  });

  // One key per draft: retrying the same text cannot create a second wish, editing starts a new one.
  let key = uuid();
  form.addEventListener('input', () => { key = uuid(); });

  let pending = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending) return;
    pending = true;
    submit.disabled = true;
    status.textContent = 'Mengirim…';
    try {
      const { wish } = await request<{ wish: { approved: boolean } }>('/api/wishes', {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.value, message: message.value, idempotencyKey: key }),
      });
      // Shown right away (approved): add it to the list here, since the public list is cached.
      if (wish.approved) {
        const added: Wish = { name: name.value.trim(), message: message.value.trim(), createdAt: new Date().toISOString() };
        document.dispatchEvent(new CustomEvent<Wish>('invitation:wish-added', { detail: added }));
      }
      message.value = '';
      key = uuid();
      status.textContent = wish.approved
        ? 'Terima kasih atas ucapan dan doanya!'
        : 'Terima kasih atas ucapan dan doanya! Ucapan akan tampil setelah ditinjau.';
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : FAILED;
    } finally {
      pending = false;
      submit.disabled = false;
    }
  });
}

/** Wishes on one page (the couple's choice). */
const WISHES_PER_PAGE = 5;

function initWishList(section: HTMLElement) {
  const list = section.querySelector<HTMLElement>('[data-wishes-list]');
  const empty = section.querySelector<HTMLElement>('[data-wishes-empty]');
  const pager = section.querySelector<HTMLElement>('[data-wishes-pager]');
  const count = section.querySelector<HTMLElement>('[data-wishes-count]');
  const pageNumber = section.querySelector<HTMLElement>('[data-wishes-page]');
  const newer = section.querySelector<HTMLButtonElement>('[data-wishes-newer]');
  const older = section.querySelector<HTMLButtonElement>('[data-wishes-older]');
  const retry = section.querySelector<HTMLButtonElement>('[data-wishes-retry]');
  const status = section.querySelector<HTMLElement>('[data-wishes-list-status]');
  if (!list || !empty || !pager || !count || !pageNumber || !newer || !older || !retry || !status) return;
  const date = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: section.dataset.timeZone });

  const render = (wish: Wish) => {
    const item = document.createElement('article');
    item.className = 'wish glass';
    const who = document.createElement('p');
    who.className = 'wish-name';
    who.textContent = wish.name;
    const text = document.createElement('p');
    text.className = 'wish-message';
    text.textContent = wish.message;
    const when = document.createElement('time');
    when.dateTime = wish.createdAt;
    when.textContent = date.format(new Date(wish.createdAt));
    item.append(who, text, when);
    return item;
  };

  // Wishes this guest just sent are shown at the top of the first page until the cached list
  // (about 15 s) includes them; once it does, they are not added a second time.
  const sent: Wish[] = [];
  const listed = new Set<string>();
  const id = (wish: Wish) => `${wish.name}\n${wish.message}`;
  const unlisted = () => sent.filter((wish) => !listed.has(id(wish)));

  // Pages are fetched by cursor, newest first: cursors[n] fetches page n, so "Newer" can go back.
  let cursors: (string | null)[] = [null];
  let page = 0;
  let wishes: Wish[] = [];
  let next: string | null = null;
  let total = 0;
  let loaded = false;
  let loading = false;

  const update = () => {
    const shown = page === 0 ? [...unlisted(), ...wishes] : wishes;
    list.replaceChildren(...(shown.length ? shown.map(render) : [empty]));
    const all = total + unlisted().length;
    const pages = Math.max(Math.ceil(total / WISHES_PER_PAGE), page + 1);
    pager.hidden = all <= WISHES_PER_PAGE && page === 0 && !next;
    count.textContent = `${all} messages.`;
    pageNumber.textContent = `${page + 1} / ${pages}`;
    // A button that becomes disabled loses keyboard focus; hand it to the other one.
    const focused = document.activeElement;
    newer.disabled = page === 0;
    older.disabled = !next;
    if (focused === newer && newer.disabled && !older.disabled) older.focus();
    if (focused === older && older.disabled && !newer.disabled) newer.focus();
  };

  const show = async (target: number, fromButton = false) => {
    if (loading) return;
    loading = true;
    list.setAttribute('aria-busy', 'true');
    status.textContent = loaded ? 'Memuat…' : '';
    try {
      const params = new URLSearchParams({ limit: String(WISHES_PER_PAGE) });
      const before = cursors[target];
      if (before) params.set('before', before);
      const result = await request<WishesPage>(`/api/wishes?${params}`);
      for (const wish of result.wishes) if (sent.some((own) => id(own) === id(wish))) listed.add(id(wish));
      page = target;
      wishes = result.wishes;
      next = result.next;
      total = result.total ?? 0;
      // A changed list (a wish added or hidden meanwhile) invalidates the cursors after this page.
      cursors = cursors.slice(0, page + 1);
      if (next) cursors.push(next);
      loaded = true;
      retry.hidden = true;
      status.textContent = '';
      update();
      // After "Older"/"Newer" at the bottom of a long page, bring the start of the page into view.
      if (fromButton && list.getBoundingClientRect().top < 0) {
        const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
        list.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
      }
    } catch (error) {
      // The invitation stays usable; the guest can try again.
      status.textContent = error instanceof Error ? error.message : FAILED;
      retry.hidden = loaded;
    } finally {
      loading = false;
      list.removeAttribute('aria-busy');
    }
  };

  document.addEventListener('invitation:wish-added', (event) => {
    sent.push((event as CustomEvent<Wish>).detail);
    if (!loaded) return; // the first load will include it
    if (page === 0) update();
    else void show(0);
  });

  newer.addEventListener('click', () => { if (page > 0) void show(page - 1, true); });
  older.addEventListener('click', () => { if (next) void show(page + 1, true); });
  retry.addEventListener('click', () => { void show(page); });
  whenNear(list, () => { void show(0); });
}
