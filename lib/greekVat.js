// Greek tax number (ΑΦΜ) check, shared by the checkout form and the server.
// Exactly 9 digits plus the official check digit: each of the first 8 digits is
// weighted by 2^(8-i), and (sum mod 11) mod 10 must equal the 9th digit. All
// zeros passes that arithmetic, so it is rejected explicitly. Catches typos; it
// cannot tell whether the number is actually registered.
export function isValidGreekVat(value) {
  const afm = String(value ?? "").trim();
  if (!/^\d{9}$/.test(afm) || afm === "000000000") return false;
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += Number(afm[i]) * 2 ** (8 - i);
  return (sum % 11) % 10 === Number(afm[8]);
}
