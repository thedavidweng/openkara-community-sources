import { createTranslator } from "./i18n.js";

const en = {
  noteLive: "Live",
  noteUpcoming: "Upcoming",
  refuseSignIn: "YouTube asks to sign in before it serves this video.",
  refusePrivate: "This video is private.",
  refuseMembers: "This video is for channel members only.",
  refuseRegion: "This video is not available in your region.",
  refuseCopyright: "This video was removed for copyright reasons.",
  refuseNotStarted: "This video has not started yet.",
  refuseUnavailable: "This video is unavailable.",
  refuseNoAudio: "YouTube offers no audio-only stream for this video.",
  refuseFormat: "YouTube offers this video's audio only as {format}, which OpenKara cannot import.",
  unreachable: "YouTube is unreachable.",
  binaryDownloadFailed: "Could not download yt-dlp.",
};

/** @typedef {keyof typeof en} MessageKey */

/** @type {Record<string, Record<MessageKey, string>>} */
export const messages = {
  en,
  "zh-CN": {
    noteLive: "直播",
    noteUpcoming: "即将开始",
    refuseSignIn: "YouTube 要求登录后才能获取这个视频。",
    refusePrivate: "这是私享视频。",
    refuseMembers: "这个视频仅限频道会员观看。",
    refuseRegion: "这个视频在你所在的地区不可用。",
    refuseCopyright: "这个视频因版权原因已被移除。",
    refuseNotStarted: "这个视频尚未开始。",
    refuseUnavailable: "这个视频不可用。",
    refuseNoAudio: "YouTube 没有为这个视频提供纯音频流。",
    refuseFormat: "YouTube 只提供 {format} 格式的音频，OpenKara 无法导入。",
    unreachable: "无法连接 YouTube。",
    binaryDownloadFailed: "无法下载 yt-dlp。",
  },
  "zh-TW": {
    noteLive: "直播",
    noteUpcoming: "即將開始",
    refuseSignIn: "YouTube 要求登入後才能取得這部影片。",
    refusePrivate: "這是私人影片。",
    refuseMembers: "這部影片僅限頻道會員觀看。",
    refuseRegion: "這部影片在你所在的地區無法使用。",
    refuseCopyright: "這部影片因版權原因已被移除。",
    refuseNotStarted: "這部影片尚未開始。",
    refuseUnavailable: "這部影片無法使用。",
    refuseNoAudio: "YouTube 沒有為這部影片提供純音訊串流。",
    refuseFormat: "YouTube 只提供 {format} 格式的音訊，OpenKara 無法匯入。",
    unreachable: "無法連線 YouTube。",
    binaryDownloadFailed: "無法下載 yt-dlp。",
  },
  ja: {
    noteLive: "ライブ",
    noteUpcoming: "公開予定",
    refuseSignIn: "この動画を取得するには YouTube へのサインインが求められています。",
    refusePrivate: "この動画は非公開です。",
    refuseMembers: "この動画はチャンネルメンバー限定です。",
    refuseRegion: "この動画はお住まいの地域では利用できません。",
    refuseCopyright: "この動画は著作権上の理由で削除されました。",
    refuseNotStarted: "この動画はまだ公開されていません。",
    refuseUnavailable: "この動画は利用できません。",
    refuseNoAudio: "YouTube はこの動画の音声のみのストリームを提供していません。",
    refuseFormat: "YouTube はこの動画の音声を {format} 形式でのみ提供しており、OpenKara では取り込めません。",
    unreachable: "YouTube に接続できません。",
    binaryDownloadFailed: "yt-dlp をダウンロードできませんでした。",
  },
};

export const t = createTranslator(messages);
