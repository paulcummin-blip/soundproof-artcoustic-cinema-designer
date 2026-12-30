/**
 * Project age utilities — uses created_date as the sole age authority.
 * Editing a project does NOT reset its age (updated_date is never used).
 */

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Whole calendar days since the project's created_date.
 * Returns null if createdDate is missing or invalid.
 *
 * `now` is an optional reference instant (ms, or anything the Date constructor
 * accepts) so callers that report deterministically — the Project Intelligence
 * export and its tests — share this same age authority with the Projects page.
 */
export function getAgeDays(createdDate, now = null) {
  if (!createdDate) return null;
  const created = new Date(createdDate);
  if (!Number.isFinite(created.getTime())) return null;
  const reference = now == null
    ? Date.now()
    : (Number.isFinite(Number(now)) ? Number(now) : new Date(now).getTime());
  if (!Number.isFinite(reference)) return null;
  const diffMs = reference - created.getTime();
  return Math.floor(diffMs / MS_PER_DAY);
}

/**
 * Formats age as: "Age: 23 days" or "Age: 1 day" (singular).
 */
export function formatAge(ageDays) {
  if (ageDays == null) return null;
  return `Age: ${ageDays} ${ageDays === 1 ? 'day' : 'days'}`;
}

// Presentation only: leave the day-based review and reporting helpers unchanged.
export function formatProjectCardAge(createdDate, now = Date.now()) {
  if (createdDate == null || createdDate === '') return null;
  const elapsed = now - new Date(createdDate).getTime();
  if (!Number.isFinite(elapsed)) return null;
  const minutes = Math.floor(elapsed / 60_000);
  const unit = (count, name) => `${count} ${name}${count === 1 ? '' : 's'}`;
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return unit(minutes, 'min');
  const hours = Math.floor(minutes / 60);
  if (hours < 3) return `${unit(hours, 'hr')} ${unit(minutes % 60, 'min')}`;
  if (hours < 24) return unit(hours, 'hr');
  return unit(Math.floor(elapsed / MS_PER_DAY), 'day');
}

/**
 * Age (in days) at which the next "Is this project still live?" review is due.
 *
 * The schedule follows the project's own age: 200, 300, 400, 500 ... days.
 * Keep Live stamps last_age_reviewed_at on the project record, so the milestone
 * already acknowledged is derived from the project's age AT THAT MOMENT:
 *   acknowledged = floor(ageAtReview / 100) * 100, next = acknowledged + 100 (never below 200).
 * Reviewing late (e.g. at 340 days) acknowledges the 300 milestone, so the next review is at 400.
 * No extra field is stored; the stamp lives on the project, so it is the same on every device.
 */
export function nextAgeReviewMilestone(createdDate, lastAgeReviewedAt) {
  if (!lastAgeReviewedAt) return 200;
  const ageAtReview = getAgeDays(createdDate, new Date(lastAgeReviewedAt).getTime());
  if (ageAtReview == null) return 200;
  return Math.max(200, Math.floor(ageAtReview / 100) * 100 + 100);
}

/**
 * Whether the age review dialog is due for a project of `ageDays`:
 * once the project reaches its next milestone (see nextAgeReviewMilestone).
 */
export function isAgeReviewDue(ageDays, lastAgeReviewedAt, createdDate) {
  if (ageDays == null || ageDays < 200) return false;
  return ageDays >= nextAgeReviewMilestone(createdDate, lastAgeReviewedAt);
}