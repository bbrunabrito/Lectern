const fs = require('fs');
const path = require('path');
const coreTelegram = require('../core/telegram');
const { TelegramService: CoreTelegramService } = coreTelegram;

function createFsThumbCache(dataDir) {
  const thumbDir = path.join(dataDir, 'thumbs');
  fs.mkdirSync(thumbDir, { recursive: true });
  return {
    has(key) {
      const file = path.join(thumbDir, key);
      return fs.existsSync(file) ? file : null;
    },
    set(key, buf) {
      const file = path.join(thumbDir, key);
      fs.writeFileSync(file, buf);
      return file;
    },
  };
}

class TelegramService extends CoreTelegramService {
  constructor({ store, dataDir }) {
    super({ store, thumbCache: createFsThumbCache(dataDir) });
  }
}

module.exports = { ...coreTelegram, TelegramService };
