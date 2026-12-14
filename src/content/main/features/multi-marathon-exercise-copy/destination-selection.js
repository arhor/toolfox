function findPreferredSection(sections = []) {
    const preferredNames = new Set(['ogłoszenie', 'ogłoszenia']);
    const section = sections.find((item) => preferredNames.has(String(item?.name || '').trim().toLowerCase()));
    return section?.sectionId ?? null;
}

export { findPreferredSection };
