import { toHex as toHexRaw } from './midiNames';

// Helper to format hex with 0x prefix
const toHex = (value: number): string => `0x${toHexRaw(value)}`;

export type SysExDecoded = {
  manufacturer: string;
  manufacturerId: string; // Hex representation
  deviceId?: number;
  messageType: string;
  messageCategory: 'universal' | 'manufacturer';
  description: string;
  details?: { label: string; value: string }[];
};

// MIDI Manufacturer IDs (1-byte)
const MANUFACTURERS: Record<number, string> = {
  0x01: 'Sequential',
  0x04: 'Moog',
  0x06: 'Lexicon',
  0x07: 'Kurzweil',
  0x0e: 'Alesis',
  0x10: 'Oberheim',
  0x11: 'PAIA',
  0x15: 'JL Cooper',
  0x18: 'E-mu',
  0x1c: 'Eventide',
  0x22: 'Synthaxe',
  0x29: 'PPG',
  0x2d: 'Hinton',
  0x2f: 'Elka',
  0x36: 'Cheetah',
  0x3e: 'Waldorf',
  0x40: 'Kawai',
  0x41: 'Roland',
  0x42: 'Korg',
  0x43: 'Yamaha',
  0x44: 'Casio',
  0x47: 'Akai',
  0x48: 'Victor',
  0x4c: 'Sony',
  0x4e: 'Teac',
  0x51: 'Fostex',
  0x52: 'Zoom',
  0x7d: 'Non-Commercial/Educational',
  0x7e: 'Universal Non-Real-Time',
  0x7f: 'Universal Real-Time',
};

// Extended manufacturer IDs (3-byte, starting with 0x00)
const EXTENDED_MANUFACTURERS: Record<string, string> = {
  '00 00 01': 'Time/Warner Interactive',
  '00 00 07': 'Digital Music Corp',
  '00 00 0e': 'MIDI Solutions',
  '00 00 1a': 'IK Multimedia',
  '00 00 1b': 'Panasonic',
  '00 00 1f': 'Zeta Music',
  '00 00 20': 'Axxes',
  '00 00 4d': 'Open Labs',
  '00 00 7f': 'Educational Use',
  '00 01 05': 'M-Audio',
  '00 01 0c': 'Ta Horng',
  '00 01 15': 'Novation',
  '00 01 1a': 'Fender',
  '00 01 55': 'Native Instruments',
  '00 01 61': 'ROLI',
  '00 01 74': 'Arturia',
  '00 01 77': 'Teenage Engineering',
  '00 20 29': 'Focusrite/Novation',
  '00 20 32': 'Behringer',
  '00 20 33': 'Access Music',
  '00 20 3c': 'Elektron',
  '00 20 4d': 'Vermona',
  '00 20 52': 'Analogue Solutions',
  '00 20 6b': 'Arturia',
  '00 20 76': 'Modal Electronics',
  '00 21 09': 'Blackstar',
  '00 21 1a': 'Expressive E',
  '00 21 27': 'Expert Sleepers',
  '00 21 35': 'Dreadbox',
};

// Universal Non-Real-Time Sub-IDs
const UNIVERSAL_NRT_SUBIDS: Record<number, string> = {
  0x01: 'Sample Dump Header',
  0x02: 'Sample Data Packet',
  0x03: 'Sample Dump Request',
  0x04: 'MIDI Time Code',
  0x05: 'Sample Dump Extensions',
  0x06: 'General Information',
  0x07: 'File Dump',
  0x08: 'MIDI Tuning',
  0x09: 'General MIDI',
  0x0a: 'Downloadable Sounds',
  0x0b: 'File Reference Message',
  0x0c: 'MIDI Visual Control',
  0x7b: 'End of File',
  0x7c: 'Wait',
  0x7d: 'Cancel',
  0x7e: 'NAK',
  0x7f: 'ACK',
};

// Universal Real-Time Sub-IDs
const UNIVERSAL_RT_SUBIDS: Record<number, string> = {
  0x01: 'MIDI Time Code',
  0x02: 'MIDI Show Control',
  0x03: 'Notation Information',
  0x04: 'Device Control',
  0x05: 'Real-Time MTC Cueing',
  0x06: 'MIDI Machine Control Commands',
  0x07: 'MIDI Machine Control Responses',
  0x08: 'MIDI Tuning',
  0x09: 'Controller Destination Setting',
  0x0a: 'Key-based Instrument Control',
  0x0b: 'Scalable Polyphony MIDI',
  0x0c: 'Mobile Phone Control',
};

// MMC Commands
const MMC_COMMANDS: Record<number, string> = {
  0x01: 'Stop',
  0x02: 'Play',
  0x03: 'Deferred Play',
  0x04: 'Fast Forward',
  0x05: 'Rewind',
  0x06: 'Record Strobe',
  0x07: 'Record Exit',
  0x08: 'Record Pause',
  0x09: 'Pause',
  0x0a: 'Eject',
  0x0b: 'Chase',
  0x0c: 'Command Error Reset',
  0x0d: 'MMC Reset',
  0x44: 'Locate',
};

// Device Control Sub-IDs
const DEVICE_CONTROL: Record<number, string> = {
  0x01: 'Master Volume',
  0x02: 'Master Balance',
  0x03: 'Master Fine Tuning',
  0x04: 'Master Coarse Tuning',
  0x05: 'Global Parameter Control',
};

function getExtendedManufacturer(data: number[]): { name: string; id: string; consumed: number } | null {
  if (data.length < 2) return null;
  // Extended manufacturer ID: 0x00 followed by 2 bytes
  // data here is already sliced past the 0x00, so we need bytes 0 and 1
  const key = `00 ${toHexRaw(data[0])} ${toHexRaw(data[1])}`.toLowerCase();
  const name = EXTENDED_MANUFACTURERS[key];
  const idStr = `0x00 ${toHexRaw(data[0])} ${toHexRaw(data[1])}`;
  if (name) {
    return { name, id: idStr, consumed: 2 };
  }
  return { name: `Unknown (${idStr})`, id: idStr, consumed: 2 };
}

function decodeUniversalNRT(data: number[], deviceId: number): Partial<SysExDecoded> {
  if (data.length < 1) {
    return { messageType: 'Universal Non-Real-Time', description: 'Incomplete message' };
  }

  const subId = data[0];
  const subIdName = UNIVERSAL_NRT_SUBIDS[subId] || `Unknown (${toHex(subId)})`;

  // Identity Request/Reply
  if (subId === 0x06 && data.length >= 2) {
    const subId2 = data[1];
    if (subId2 === 0x01) {
      return {
        messageType: 'Identity Request',
        description: deviceId === 0x7f ? 'Requesting identity from all devices' : `Requesting identity from device ${deviceId}`,
      };
    }
    if (subId2 === 0x02 && data.length >= 5) {
      // Identity Reply: [06 02 manufacturer family model version]
      const mfr = data[2];
      const mfrName = MANUFACTURERS[mfr] || `Unknown (${toHex(mfr)})`;
      const family = data.length >= 5 ? `${toHex(data[3])} ${toHex(data[4])}` : 'N/A';
      const model = data.length >= 7 ? `${toHex(data[5])} ${toHex(data[6])}` : 'N/A';
      const version = data.length >= 11 ? `${data[7]}.${data[8]}.${data[9]}.${data[10]}` : 'N/A';
      return {
        messageType: 'Identity Reply',
        description: `${mfrName} device responded`,
        details: [
          { label: 'Manufacturer', value: mfrName },
          { label: 'Family', value: family },
          { label: 'Model', value: model },
          { label: 'Version', value: version },
        ],
      };
    }
  }

  return { messageType: subIdName, description: `Universal Non-Real-Time: ${subIdName}` };
}

function decodeUniversalRT(data: number[], deviceId: number): Partial<SysExDecoded> {
  if (data.length < 1) {
    return { messageType: 'Universal Real-Time', description: 'Incomplete message' };
  }

  const subId = data[0];
  const subIdName = UNIVERSAL_RT_SUBIDS[subId] || `Unknown (${toHex(subId)})`;

  // Device Control (Master Volume, etc.)
  if (subId === 0x04 && data.length >= 2) {
    const controlType = data[1];
    const controlName = DEVICE_CONTROL[controlType] || `Unknown (${toHex(controlType)})`;

    if (controlType === 0x01 && data.length >= 4) {
      // Master Volume: [04 01 LSB MSB]
      const lsb = data[2];
      const msb = data[3];
      const volume = (msb << 7) | lsb;
      const percent = Math.round((volume / 16383) * 100);
      return {
        messageType: 'Master Volume',
        description: `Master Volume: ${percent}%`,
        details: [
          { label: 'Volume', value: `${percent}%` },
          { label: 'Raw Value', value: `${volume} / 16383` },
        ],
      };
    }

    return { messageType: controlName, description: `Device Control: ${controlName}` };
  }

  // MMC Commands
  if (subId === 0x06 && data.length >= 2) {
    const command = data[1];
    const commandName = MMC_COMMANDS[command] || `Unknown (${toHex(command)})`;
    return {
      messageType: `MMC: ${commandName}`,
      description: `MIDI Machine Control: ${commandName}`,
      details: [
        { label: 'Command', value: commandName },
        { label: 'Target Device', value: deviceId === 0x7f ? 'All Devices' : `Device ${deviceId}` },
      ],
    };
  }

  // MIDI Show Control
  if (subId === 0x02 && data.length >= 3) {
    const commandFormat = data[1];
    const command = data[2];
    const formats: Record<number, string> = {
      0x01: 'Lighting',
      0x02: 'Moving Lights',
      0x10: 'Sound',
      0x20: 'Video',
      0x30: 'Projection',
      0x40: 'Process Control',
      0x50: 'Pyro',
      0x7f: 'All Types',
    };
    const commands: Record<number, string> = {
      0x01: 'GO',
      0x02: 'STOP',
      0x03: 'RESUME',
      0x04: 'TIMED_GO',
      0x05: 'LOAD',
      0x06: 'SET',
      0x07: 'FIRE',
      0x0a: 'GO_OFF',
    };
    const formatName = formats[commandFormat] || `Format ${toHex(commandFormat)}`;
    const commandName = commands[command] || `Command ${toHex(command)}`;
    return {
      messageType: `MSC: ${commandName}`,
      description: `MIDI Show Control: ${formatName} ${commandName}`,
      details: [
        { label: 'Format', value: formatName },
        { label: 'Command', value: commandName },
      ],
    };
  }

  return { messageType: subIdName, description: `Universal Real-Time: ${subIdName}` };
}

export function decodeSysEx(data: number[] | undefined): SysExDecoded {
  if (!data || data.length === 0) {
    return {
      manufacturer: 'Unknown',
      manufacturerId: 'N/A',
      messageType: 'Empty SysEx',
      messageCategory: 'manufacturer',
      description: 'No data in SysEx message',
    };
  }

  const firstByte = data[0];

  // Universal Non-Real-Time
  if (firstByte === 0x7e) {
    const deviceId = data.length > 1 ? data[1] : 0x7f;
    const decoded = decodeUniversalNRT(data.slice(2), deviceId);
    return {
      manufacturer: 'Universal Non-Real-Time',
      manufacturerId: '0x7E',
      deviceId,
      messageCategory: 'universal',
      messageType: decoded.messageType || 'Universal NRT',
      description: decoded.description || 'Universal Non-Real-Time message',
      details: decoded.details,
    };
  }

  // Universal Real-Time
  if (firstByte === 0x7f) {
    const deviceId = data.length > 1 ? data[1] : 0x7f;
    const decoded = decodeUniversalRT(data.slice(2), deviceId);
    return {
      manufacturer: 'Universal Real-Time',
      manufacturerId: '0x7F',
      deviceId,
      messageCategory: 'universal',
      messageType: decoded.messageType || 'Universal RT',
      description: decoded.description || 'Universal Real-Time message',
      details: decoded.details,
    };
  }

  // Extended manufacturer ID (starts with 0x00)
  if (firstByte === 0x00 && data.length >= 3) {
    const extended = getExtendedManufacturer(data.slice(1));
    if (extended) {
      return {
        manufacturer: extended.name,
        manufacturerId: extended.id,
        messageCategory: 'manufacturer',
        messageType: 'Manufacturer Message',
        description: `${extended.name} proprietary message (${data.length} bytes)`,
      };
    }
  }

  // Standard 1-byte manufacturer ID
  const manufacturerName = MANUFACTURERS[firstByte] || `Unknown (${toHex(firstByte)})`;
  const deviceId = data.length > 1 ? data[1] : undefined;

  return {
    manufacturer: manufacturerName,
    manufacturerId: toHex(firstByte),
    deviceId,
    messageCategory: 'manufacturer',
    messageType: 'Manufacturer Message',
    description: `${manufacturerName} proprietary message (${data.length} bytes)`,
  };
}
