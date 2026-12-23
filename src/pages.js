export const PER_PAGE = 2;

// Pages fill PER_PAGE photos at a time; leaves are the physical sheets that turn on the spine.
// Spread: each sheet carries a right page (front) and the next left page (back).
// Single: each sheet carries one page; its back is plain paper.
export function buildLeaves(photos, single) {
  const pages = [{ kind: 'inside' }];
  for (let i = 0; i < photos.length; i += PER_PAGE) pages.push({ kind: 'photos', photos: photos.slice(i, i + PER_PAGE), start: i });
  if (single) return [{ front: { kind: 'cover' } }, ...pages.map((p) => ({ front: p }))];
  if (pages.length % 2 === 0) pages.push({ kind: 'end' });
  const leaves = [{ front: { kind: 'cover' }, back: pages[0] }];
  for (let i = 1; i < pages.length; i += 2) leaves.push({ front: pages[i], back: pages[i + 1] });
  return leaves;
}
