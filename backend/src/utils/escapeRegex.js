// CONCEPT: Injection awareness
// Makes user text safe inside a regular expression: "a.*" matches only a literal "a.*".
export const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
