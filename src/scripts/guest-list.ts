// Staff guest list (/checkin/daftar/): everyone who answered "hadir", loaded once from
// /api/checkin with the staff key stored by the check-in page, then filtered on the phone by
// name or group and by arrival. A guest can be checked in from the list with two taps.
import type { AttendingGuest, CheckInParty } from '../lib/contracts';
import { StaffError, staffCall, staffKey } from './staff-api';

type Show = 'all' | 'waiting' | 'arrived';
interface Row { guest: AttendingGuest; item: HTMLLIElement; text: string; meta: HTMLElement }

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('id-ID');
const CONFIRM_MS = 4000;

export function initGuestList() {
  const root = document.querySelector<HTMLElement>('[data-guest-list]');
  if (!root) return;
  const $ = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const signedOut = $<HTMLElement>('[data-signed-out]');
  const signedOutText = $<HTMLElement>('[data-signed-out-text]');
  const area = $<HTMLElement>('[data-list-area]');
  const summary = $<HTMLElement>('[data-summary]');
  const filter = $<HTMLInputElement>('[data-filter]');
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[data-show]')];
  const reload = $<HTMLButtonElement>('[data-reload]');
  const status = $<HTMLElement>('[data-list-status]');
  const list = $<HTMLUListElement>('[data-rows]');
  const time = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: root.dataset.timeZone });

  let key = staffKey.get();
  let rows: Row[] = [];
  let show: Show = 'all';

  const signOut = (message: string) => {
    key = null;
    staffKey.clear();
    area.hidden = true;
    signedOutText.textContent = `${message} Silakan masuk kembali di halaman check-in.`;
    signedOut.hidden = false;
  };

  const metaText = (guest: AttendingGuest) => [guest.group ? `Grup ${guest.group}` : '', `${guest.guestCount} orang`]
    .filter(Boolean).join(' · ');

  const updateSummary = () => {
    const people = rows.reduce((sum, { guest }) => sum + guest.guestCount, 0);
    const arrived = rows.filter(({ guest }) => guest.checkedInAt);
    const arrivedPeople = arrived.reduce((sum, { guest }) => sum + guest.guestCount, 0);
    summary.textContent = `${rows.length} konfirmasi hadir (${people} orang) · ${arrived.length} sudah datang (${arrivedPeople} orang)`;
  };

  const applyFilter = () => {
    const query = fold(filter.value.trim());
    let visible = 0;
    for (const row of rows) {
      const arrived = Boolean(row.guest.checkedInAt);
      const match = (!query || row.text.includes(query))
        && (show === 'all' || (show === 'arrived') === arrived);
      row.item.hidden = !match;
      if (match) visible++;
    }
    status.textContent = !rows.length ? 'Belum ada tamu yang konfirmasi hadir.'
      : visible ? `${visible} ditampilkan` : 'Tidak ada tamu yang cocok.';
  };

  const arrivedLabel = (checkedInAt: string) => {
    const label = document.createElement('span');
    label.className = 'arrived';
    label.textContent = `✓ ${time.format(new Date(checkedInAt))}`;
    return label;
  };

  const checkInButton = (row: Row) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button';
    button.textContent = 'Check-in';
    button.setAttribute('aria-label', `Check-in ${row.guest.name}`);
    let armed = 0;
    const disarm = () => {
      window.clearTimeout(armed);
      armed = 0;
      button.classList.remove('confirm');
      button.textContent = 'Check-in';
    };
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      // First tap asks to confirm, so a tap while scrolling records nothing.
      if (!armed) {
        button.classList.add('confirm');
        button.textContent = 'Yakin?';
        armed = window.setTimeout(disarm, CONFIRM_MS);
        return;
      }
      disarm();
      button.disabled = true;
      button.textContent = '…';
      const { guest } = row;
      try {
        const { party } = await staffCall<{ party: CheckInParty }>(
          guest.memberId ? { partyId: guest.partyId, memberId: guest.memberId } : { partyId: guest.partyId }, key);
        const arrivedAt = (guest.memberId ? party.member?.checkedInAt : party.checkedInAt) ?? new Date().toISOString();
        guest.checkedInAt = arrivedAt;
        button.replaceWith(arrivedLabel(arrivedAt));
        row.meta.textContent = `${metaText(guest)} · ${party.already ? 'sudah check-in sebelumnya' : 'baru check-in'}`;
        updateSummary();
      } catch (error) {
        if (error instanceof StaffError) { signOut(error.message); return; }
        button.disabled = false;
        button.textContent = 'Check-in';
        status.textContent = `${guest.name}: ${error instanceof Error ? error.message : 'Terjadi kesalahan.'}`;
      }
    });
    return button;
  };

  const render = (guests: AttendingGuest[]) => {
    rows = guests.map((guest) => {
      const item = document.createElement('li');
      const who = document.createElement('span');
      who.className = 'who';
      const name = document.createElement('span');
      name.className = 'who-name';
      name.textContent = guest.name;
      const meta = document.createElement('span');
      meta.className = 'who-meta';
      meta.textContent = metaText(guest);
      who.append(name, meta);
      item.append(who);
      const row: Row = { guest, item, meta, text: fold(`${guest.name} ${guest.group ?? ''}`) };
      item.append(guest.checkedInAt ? arrivedLabel(guest.checkedInAt) : checkInButton(row));
      return row;
    });
    list.replaceChildren(...rows.map((row) => row.item));
    updateSummary();
    applyFilter();
  };

  const load = async () => {
    if (!key) {
      area.hidden = true;
      signedOut.hidden = false;
      return;
    }
    signedOut.hidden = true;
    area.hidden = false;
    reload.disabled = true;
    status.textContent = 'Memuat daftar…';
    try {
      const { guests } = await staffCall<{ guests: AttendingGuest[] }>({ list: 'attending' }, key);
      render(guests);
    } catch (error) {
      if (error instanceof StaffError) signOut(error.message);
      else status.textContent = error instanceof Error ? error.message : 'Terjadi kesalahan.';
    } finally {
      reload.disabled = false;
    }
  };

  filter.addEventListener('input', applyFilter);
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      show = (tab.dataset.show as Show | undefined) ?? 'all';
      for (const other of tabs) other.setAttribute('aria-pressed', String(other === tab));
      applyFilter();
    });
  }
  reload.addEventListener('click', () => { void load(); });

  void load();
}
