const { convert, areCompatible, normalizeUnit } = require('../src/services/unitService');

describe('Phase 2: unitService (M3)', () => {
  test('converts mass units kg <-> g accurately with decimal.js', () => {
    expect(convert(1.5, 'kg', 'g')).toBe(1500);
    expect(convert(250, 'g', 'kg')).toBe(0.25);
    expect(convert(0.1, 'kg', 'g') + convert(0.2, 'kg', 'g')).toBe(300);
    expect(convert(40, 'kg', 'g')).toBe(40000);
  });

  test('converts volume units litre <-> ml accurately', () => {
    expect(convert(10.5, 'litre', 'ml')).toBe(10500);
    expect(convert(500, 'ml', 'litre')).toBe(0.5);
    expect(convert(2, 'L', 'ml')).toBe(2000);
  });

  test('converts pack units carton <-> packet (1 carton = 20 packets)', () => {
    expect(convert(1, 'carton', 'packet')).toBe(20);
    expect(convert(9, 'carton', 'packet')).toBe(180);
    expect(convert(10, 'carton', 'packet')).toBe(200);
    expect(convert(50, 'packet', 'carton')).toBe(2.5);
    expect(convert(180, 'packets', 'cartons')).toBe(9);
  });

  test('handles piece identity conversion and zero', () => {
    expect(convert(200, 'piece', 'pcs')).toBe(200);
    expect(convert(0, 'kg', 'g')).toBe(0);
  });

  test('throws on incompatible unit conversions', () => {
    expect(() => convert(10, 'kg', 'litre')).toThrow(/Incompatible units/);
    expect(() => convert(5, 'kg', 'packet')).toThrow(/Incompatible units/);
    expect(() => convert(1, 'carton', 'piece')).toThrow(/Incompatible units/);
    expect(() => convert(1, 'litre', 'g')).toThrow(/Incompatible units/);
  });

  test('throws on unknown or invalid units and invalid quantities', () => {
    expect(() => normalizeUnit('gallon')).toThrow(/Unsupported unit/);
    expect(() => convert(1, 'boxx', 'packet')).toThrow(/Unsupported unit/);
    expect(() => convert('abc', 'kg', 'g')).toThrow(/Invalid quantity/);
    expect(areCompatible('kg', 'g')).toBe(true);
    expect(areCompatible('kg', 'ml')).toBe(false);
  });
});
