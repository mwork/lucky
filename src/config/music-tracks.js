// 背景音乐歌单：public/music 下的真实音频文件（循环播放，切歌按列表顺序）
// 新增曲目：把 mp3 放进 public/music，再在这里加一行即可
export const MUSIC_BASE = './music/';

export const MUSIC_TRACKS = [
  { id: 'amazon', name: 'Amazon (动感高燃版) - La Mer、R1chz、DJ铁柱', file: 'Amazon (动感高燃版) - La Mer、R1chz、DJ铁柱、еяхат музыка、404Hz.mp3' },
  { id: 'smoke', name: 'Amazon - Smoke', file: 'Amazon - Smoke.mp3' },
  { id: 'try', name: 'Try - Andre Juss', file: 'Try - Andre Juss.mp3' },
  { id: 'flyPhonk', name: '反派出场曲 (Fly PHONK) - 越心', file: '反派出场曲 (Fly PHONK) - 越心.mp3' },
  { id: 'qiuLong', name: '囚笼 - 北千川', file: '囚笼 - 北千川.mp3' },
  { id: 'huanZhou', name: '幻昼5.0 (伏黑甚尔进行曲) - 烁烁', file: '幻昼5.0 (伏黑甚尔进行曲) - 烁烁(畅听旋律).mp3' },
];

export function musicTrackUrl(track) {
  return MUSIC_BASE + encodeURIComponent(track.file);
}