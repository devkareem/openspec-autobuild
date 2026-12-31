const SIGNS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** What a person wrote is shown as it is, also when it looks like HTML. */
export const escape = (text) => text.replace(/[&<>"']/g, (sign) => SIGNS[sign]);
