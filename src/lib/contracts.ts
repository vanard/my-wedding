/** Same-origin API contracts shared by api/ (server) and src/scripts/ (browser). Types only. */
export type Attendance = 'attending' | 'declined';
/**
 * `name` is set only on a group response: the name the person entered or picked.
 * `memberId` is set when the group lists its members: the member this phone answered for.
 */
export interface Rsvp { attendance: Attendance; guestCount: number; updatedAt: string; name?: string; memberId?: string }
/** A name on a group's member list, as the guest sees it (no one else's answer). */
export interface GuestMember { id: string; name: string; taken: boolean; mine: boolean }
/**
 * The visitor's own invitation, from GET /api/guest (requires their personal code).
 * A group link is shared: each person answers for themselves, and `rsvp` is this browser's own
 * answer (identified by X-Respondent-Key). With `members`, the person picks their name from the
 * list; otherwise they type it.
 */
export interface Party { name: string; maxGuests: number; group: boolean; rsvp: Rsvp | null; members?: GuestMember[] }
/** Public wish: only these fields ever leave the server. */
export interface PublicWish { name: string; message: string; createdAt: string }
/** One page of wishes; `total` counts every published wish, for the page counter. */
export interface WishesPage { wishes: PublicWish[]; next: string | null; total: number }
/** Totals of a group invitation: answers received and people attending. */
export interface GroupSummary { responses: number; guests: number }
/**
 * A person in a group as staff see it: a listed member, or someone who typed their name on the
 * group's RSVP. Their answer, head count (a listed member is one person) and arrival.
 */
export interface StaffMember { id: string; name: string; attendance: Attendance | null; guestCount?: number; checkedInAt: string | null }
/**
 * Staff check-in result or search hit. `group` is set only for group invitations; `members` is
 * the group's people (listed members and typed names, possibly none); `member` when one
 * person's arrival was just recorded.
 */
export interface CheckInParty {
  id: string; name: string; maxGuests: number; checkedInAt: string | null; already?: boolean; rsvp: Rsvp | null;
  group?: GroupSummary | null; members?: StaffMember[] | null; member?: StaffMember | null;
}
/**
 * Staff guest list: one person or invitation that answered hadir. `memberId` and `group` are set
 * for someone answering through a group link; `guestCount` is the head count of that answer.
 */
export interface AttendingGuest {
  partyId: string; memberId: string | null; name: string; group: string | null; guestCount: number; checkedInAt: string | null;
}
export interface ApiError { error: { code: string; message: string } }
