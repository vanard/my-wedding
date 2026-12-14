// Shared by the staff pages (/checkin/ and /checkin/daftar/): the staff key kept in this
// device's localStorage, and calls to /api/checkin with it.
const KEY = 'wedding-staff-key';

export const staffKey = {
  get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: (value: string) => { try { localStorage.setItem(KEY, value); } catch { /* kept for this page only */ } },
  clear: () => { try { localStorage.removeItem(KEY); } catch { /* nothing stored */ } },
};

/** The staff key was refused: sign in again. */
export class StaffError extends Error {}

export async function staffCall<T>(body: object, key: string | null): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/checkin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Staff-Key': key ?? '' },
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
