/** Short random id with a readable prefix. Not cryptographic; fine for demo records. */
export const uid = (p = "id") => `${p}_${Math.random().toString(36).slice(2, 9)}`;
