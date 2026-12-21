export function integer(name: string, value: string, max: number, min = 1) {
  const parsed = Number(value);
  if (!/^\d+$/.test(value) || parsed < min || parsed > max) {
    throw new Error(`${name} deve ser um inteiro entre ${min} e ${max}`);
  }
  return parsed;
}
