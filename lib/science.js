import evidence from "../datasets/science/evidence.json" with { type: "json" };

const normalize = text => text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").trim();

export function searchEvidence({query, id, role, offset = 0, limit = 5} = {}) {
  const {records, ...metadata} = evidence;
  const terms = query === undefined ? [] : normalize(query).split(/\s+/).filter(Boolean);
  const matches = records.filter(r => {
    if (id !== undefined && id.trim().toUpperCase() !== r.id) return false;
    if (role && r.role !== role) return false;
    if (query === undefined) return true;
    const text = normalize([r.id, r.pmid, r.doi, r.topic, r.title, r.authors, r.year, r.journal,
      r.design, r.sample, r.finding, r.limit, r.appraisal].join(" "));
    return terms.length > 0 && terms.every(term => text.includes(term));
  });
  return {...metadata, total: matches.length, offset,
    next_offset: offset + limit < matches.length ? offset + limit : null,
    records: matches.slice(offset, offset + limit)};
}
