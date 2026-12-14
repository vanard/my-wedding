// Staff guest list (/checkin/daftar/) against a fake /api/checkin: filtering, and that a
// check-in needs a second tap.
import { test, expect, type Page } from '@playwright/test';

const guests = [
  { partyId: '00000000-0000-4000-8000-00000000000a', memberId: null, name: 'Keluarga Budi', group: null, guestCount: 4, checkedInAt: null },
  { partyId: '00000000-0000-4000-8000-00000000000b', memberId: '3c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d4e5', name: 'Sari', group: 'Teman Kantor', guestCount: 1, checkedInAt: '2026-12-20T03:40:00Z' },
  { partyId: '00000000-0000-4000-8000-00000000000c', memberId: null, name: 'Mas Aziz', group: null, guestCount: 2, checkedInAt: null },
];

async function open(page: Page, bodies: Record<string, unknown>[]) {
  await page.addInitScript(() => localStorage.setItem('wedding-staff-key', 'staff-key-for-tests-0123456789'));
  await page.route('**/api/checkin', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    bodies.push(body);
    if (body.list === 'attending') return route.fulfill({ json: { guests } });
    return route.fulfill({ json: { party: { id: body.partyId, name: 'Mas Aziz', maxGuests: 2, checkedInAt: '2026-12-20T04:05:00Z', already: false, rsvp: null } } });
  });
  await page.goto('/checkin/daftar/');
}

test('lists hadir guests and filters them by name, group and arrival', async ({ page }) => {
  await open(page, []);
  await expect(page.locator('[data-summary]')).toHaveText('3 konfirmasi hadir (7 orang) · 1 sudah datang (1 orang)');
  const rows = page.locator('[data-rows] li:visible');
  await expect(rows).toHaveCount(3);
  await page.getByLabel('Cari nama atau grup').fill('kantor');
  await expect(rows).toHaveText([/Sari/]);
  await page.getByLabel('Cari nama atau grup').fill('');
  await page.getByRole('button', { name: 'Belum datang' }).click();
  await expect(rows).toHaveText([/Keluarga Budi/, /Mas Aziz/]);
  await page.getByRole('button', { name: 'Sudah datang' }).click();
  await expect(rows).toHaveText([/Sari.*✓/]);
});

test('a check-in from the list needs a second tap', async ({ page }) => {
  const bodies: Record<string, unknown>[] = [];
  await open(page, bodies);
  const button = page.getByRole('button', { name: 'Check-in Mas Aziz' });
  await button.click();
  await expect(button).toHaveText('Yakin?');
  expect(bodies).toEqual([{ list: 'attending' }]);
  await button.click();
  await expect(page.locator('li', { hasText: 'Mas Aziz' })).toContainText('baru check-in');
  expect(bodies[1]).toEqual({ partyId: '00000000-0000-4000-8000-00000000000c' });
  await expect(page.locator('[data-summary]')).toHaveText('3 konfirmasi hadir (7 orang) · 2 sudah datang (3 orang)');
});

test('without a staff key it asks to sign in on the check-in page', async ({ page }) => {
  await page.goto('/checkin/daftar/');
  await expect(page.getByText('Masuk dulu dengan kunci petugas')).toBeVisible();
  await expect(page.locator('[data-list-area]')).toBeHidden();
});
