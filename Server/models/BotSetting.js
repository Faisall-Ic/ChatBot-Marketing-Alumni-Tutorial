import mongoose from 'mongoose';

const botSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    isBotEnabled: { type: Boolean, default: true },
    updatedBy: { type: String, default: 'system' },
    updatedAt: { type: Date, default: Date.now },
  },
  {
    collection: 'bot_settings',
    versionKey: false,
  }
);

const BotSetting =
  mongoose.models.BotSetting || mongoose.model('BotSetting', botSettingSchema);
export default BotSetting;
