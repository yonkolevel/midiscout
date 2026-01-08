import { describe, it, expect } from 'vitest';
import { decodeSysEx } from './sysexDecoder';

describe('sysexDecoder', () => {
  describe('empty/invalid data', () => {
    it('should handle undefined data', () => {
      const result = decodeSysEx(undefined);
      expect(result.manufacturer).toBe('Unknown');
      expect(result.messageType).toBe('Empty SysEx');
    });

    it('should handle empty array', () => {
      const result = decodeSysEx([]);
      expect(result.manufacturer).toBe('Unknown');
      expect(result.messageType).toBe('Empty SysEx');
    });
  });

  describe('manufacturer identification', () => {
    it('should identify Roland (0x41)', () => {
      const result = decodeSysEx([0x41, 0x10, 0x42, 0x12]);
      expect(result.manufacturer).toBe('Roland');
      expect(result.manufacturerId).toBe('0x41');
      expect(result.messageCategory).toBe('manufacturer');
    });

    it('should identify Yamaha (0x43)', () => {
      const result = decodeSysEx([0x43, 0x10, 0x4c, 0x00]);
      expect(result.manufacturer).toBe('Yamaha');
      expect(result.manufacturerId).toBe('0x43');
    });

    it('should identify Korg (0x42)', () => {
      const result = decodeSysEx([0x42, 0x30, 0x00, 0x01]);
      expect(result.manufacturer).toBe('Korg');
      expect(result.manufacturerId).toBe('0x42');
    });

    it('should identify Sequential (0x01)', () => {
      const result = decodeSysEx([0x01, 0x00, 0x00]);
      expect(result.manufacturer).toBe('Sequential');
    });

    it('should handle unknown manufacturer', () => {
      const result = decodeSysEx([0x55, 0x00, 0x00]);
      expect(result.manufacturer).toContain('Unknown');
      expect(result.manufacturerId).toBe('0x55');
    });

    it('should extract device ID from second byte', () => {
      const result = decodeSysEx([0x41, 0x17, 0x42, 0x12]);
      expect(result.deviceId).toBe(0x17);
    });
  });

  describe('extended manufacturer IDs (3-byte)', () => {
    it('should identify Native Instruments', () => {
      const result = decodeSysEx([0x00, 0x01, 0x55, 0x00, 0x00]);
      expect(result.manufacturer).toBe('Native Instruments');
      expect(result.manufacturerId).toContain('01 55');
    });

    it('should identify Arturia', () => {
      const result = decodeSysEx([0x00, 0x20, 0x6b, 0x00, 0x00]);
      expect(result.manufacturer).toBe('Arturia');
    });

    it('should handle unknown extended ID', () => {
      const result = decodeSysEx([0x00, 0x99, 0x99, 0x00, 0x00]);
      expect(result.manufacturer).toContain('Unknown');
    });
  });

  describe('Universal Non-Real-Time (0x7E)', () => {
    it('should identify Identity Request', () => {
      // F0 7E 7F 06 01 F7 (Identity Request to all devices)
      const result = decodeSysEx([0x7e, 0x7f, 0x06, 0x01]);
      expect(result.manufacturer).toBe('Universal Non-Real-Time');
      expect(result.manufacturerId).toBe('0x7E');
      expect(result.messageType).toBe('Identity Request');
      expect(result.messageCategory).toBe('universal');
      expect(result.deviceId).toBe(0x7f);
    });

    it('should identify Identity Reply', () => {
      // F0 7E 00 06 02 41 01 02 03 04 00 00 00 00 F7
      const result = decodeSysEx([0x7e, 0x00, 0x06, 0x02, 0x41, 0x01, 0x02, 0x03, 0x04, 0x00, 0x00, 0x00, 0x00]);
      expect(result.messageType).toBe('Identity Reply');
      expect(result.details).toBeDefined();
      expect(result.details?.some(d => d.label === 'Manufacturer')).toBe(true);
    });

    it('should handle incomplete Universal NRT message', () => {
      const result = decodeSysEx([0x7e]);
      expect(result.manufacturer).toBe('Universal Non-Real-Time');
    });
  });

  describe('Universal Real-Time (0x7F)', () => {
    it('should identify Master Volume', () => {
      // F0 7F 7F 04 01 00 64 F7 (Master Volume at ~50%)
      const result = decodeSysEx([0x7f, 0x7f, 0x04, 0x01, 0x00, 0x40]);
      expect(result.manufacturer).toBe('Universal Real-Time');
      expect(result.manufacturerId).toBe('0x7F');
      expect(result.messageType).toBe('Master Volume');
      expect(result.messageCategory).toBe('universal');
      expect(result.details?.some(d => d.label === 'Volume')).toBe(true);
    });

    it('should identify MMC Stop', () => {
      // F0 7F 7F 06 01 F7 (MMC Stop to all devices)
      const result = decodeSysEx([0x7f, 0x7f, 0x06, 0x01]);
      expect(result.messageType).toBe('MMC: Stop');
    });

    it('should identify MMC Play', () => {
      const result = decodeSysEx([0x7f, 0x7f, 0x06, 0x02]);
      expect(result.messageType).toBe('MMC: Play');
    });

    it('should identify MMC Record', () => {
      const result = decodeSysEx([0x7f, 0x7f, 0x06, 0x06]);
      expect(result.messageType).toBe('MMC: Record Strobe');
    });

    it('should identify MMC Rewind', () => {
      const result = decodeSysEx([0x7f, 0x7f, 0x06, 0x05]);
      expect(result.messageType).toBe('MMC: Rewind');
    });

    it('should identify MMC Fast Forward', () => {
      const result = decodeSysEx([0x7f, 0x7f, 0x06, 0x04]);
      expect(result.messageType).toBe('MMC: Fast Forward');
    });

    it('should identify MIDI Show Control GO', () => {
      // F0 7F deviceId 02 commandFormat command ...
      const result = decodeSysEx([0x7f, 0x01, 0x02, 0x01, 0x01]);
      expect(result.messageType).toBe('MSC: GO');
      expect(result.details?.some(d => d.value === 'Lighting')).toBe(true);
    });

    it('should handle incomplete Universal RT message', () => {
      const result = decodeSysEx([0x7f]);
      expect(result.manufacturer).toBe('Universal Real-Time');
    });
  });

  describe('message description', () => {
    it('should include byte count in description for manufacturer messages', () => {
      const result = decodeSysEx([0x41, 0x10, 0x42, 0x12, 0x00, 0x00, 0x00]);
      expect(result.description).toContain('7 bytes');
    });
  });
});
