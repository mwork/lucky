// 本地祝福文案库：当开放接口不可用或超时时兜底，随机挑一套避开当前已显示的内容。
// 每套 8 行，每行一句，格式为「中文 | English」，中英对照显示。
import { parseBlessingLine } from './blessing-format.js';

export const BLESSING_LIBRARY = [
  [
    '这一年，风雪兼程，辛苦了。 | Through wind and snow, you made it. Well done.',
    '那些咬牙走过的路，都算数。 | Every road you braved with grit still counts.',
    '往后的日子，还长。 | There is still a long road ahead.',
    '愿你眼里有光，心中有暖， | May your eyes hold light, your heart hold warmth,',
    '所求皆如愿，所行化坦途， | may all you wish come true, all roads run smooth,',
    '累了，就停下来歇一歇。 | and when you are tired, stop and rest a while.',
    '愿你被岁月温柔以待， | May the years treat you gently,',
    '愿星光常伴左右，岁岁平安。 | and starlight walk with you, year after year.',
  ],
  [
    '夜色很长，星星会替你照亮。 | The night is long; the stars will light your way.',
    '所有熬过的夜，都会变成光。 | Every late night you endured will turn to light.',
    '愿你走过的每一步，都算数。 | May every step you take count for something.',
    '愿你遇见的人，都真心待你。 | May everyone you meet treat you with a true heart.',
    '冷的时候，记得抱抱自己。 | When it is cold, remember to hug yourself.',
    '愿你三冬暖，愿你春不寒。 | May your winters be warm, your springs gentle.',
    '愿你天黑有灯，下雨有伞。 | May you have a lamp at night, an umbrella in rain.',
    '愿你此后一路，皆是坦途。 | May every road ahead of you be smooth and open.',
  ],
  [
    '你已经做得很好了。 | You have already done so well.',
    '不必赶路，也不必和谁比较。 | No need to rush or compare yourself to anyone.',
    '你走过的弯路，都会成为风景。 | Even your detours will become scenery.',
    '允许自己偶尔慢下来。 | Let yourself slow down once in a while.',
    '愿你的坚持，终有回响。 | May your persistence finally find its echo.',
    '愿你的努力，都不被辜负。 | May none of your efforts ever be in vain.',
    '愿你想去的地方，都能抵达。 | May you reach every place you long to go.',
    '愿你永远有重新出发的勇气。 | May you always have the courage to start again.',
  ],
  [
    '旧的一页，轻轻翻过。 | Let the old page turn softly.',
    '新的一年，愿日子清透。 | In the new year, may your days be clear and bright.',
    '愿你所遇，皆是温柔。 | May everything you meet be gentle.',
    '愿你眉目舒展，顺问冬安。 | May your brow unknit; warm winter wishes to you.',
    '愿新岁胜旧年，所愿皆所得。 | May the new year outshine the old and grant every wish.',
    '愿三餐四季，都有好滋味。 | May every meal and season savor of good things.',
    '愿家人闲坐，灯火可亲。 | May family sit together by a warm, gentle light.',
    '愿岁岁常欢愉，年年皆胜意。 | May every year bring joy and exceed all your hopes.',
  ],
  [
    '清晨的粥，黄昏的风，都值得。 | Morning porridge, evening breeze — all are worth it.',
    '愿你的日子，不慌不忙。 | May your days unfold unhurried and unflustered.',
    '愿你把生活过成喜欢的样子。 | May you shape your life into something you love.',
    '愿你的厨房总有烟火气。 | May your kitchen always hold the warmth of home.',
    '愿你的窗台总有花开。 | May flowers always bloom on your windowsill.',
    '愿你早睡早起，好好吃饭。 | May you sleep well, rise early, and eat well.',
    '愿平凡的日子里，藏着小小的欢喜。 | May ordinary days hide small, quiet joys.',
    '愿每一天，都被人间温柔以待。 | May each day meet you with the world\'s tenderness.',
  ],
  [
    '遇见你，是星河落入人间。 | Meeting you was the Milky Way falling to earth.',
    '愿有人陪你立黄昏，问你粥可温。 | May someone watch the dusk with you and warm your porridge.',
    '愿你的笑意，被谁好好收藏。 | May someone treasure your smile with care.',
    '愿你被坚定地选择，被好好地爱。 | May you be chosen surely and loved deeply.',
    '愿有人懂你的沉默与逞强。 | May someone understand your silence and your brave face.',
    '愿你们的未来，有彼此有星光。 | May your future hold each other and the stars.',
    '愿所有偏爱，都恰逢其时。 | May every devotion arrive right on time.',
    '愿岁岁年年，有人共你赏星光。 | May someone share the starlight with you, year after year.',
  ],
  [
    '愿你抬头有星空，低头有路。 | May you look up to stars and down to a path.',
    '愿你心中的火，永不熄灭。 | May the fire in your heart never go out.',
    '愿你奔赴山海，终见繁花。 | May you cross mountains and seas to find flowers in bloom.',
    '愿你的梦想，开出花来。 | May your dreams blossom into flowers.',
    '愿你走过半生，归来仍是少年。 | May you come back from half a life still young at heart.',
    '愿你的故事，都值得一读再读。 | May your story be worth reading again and again.',
    '愿你眼里有星辰，胸中有丘壑。 | May your eyes hold stars and your heart hold hills.',
    '愿你此生尽兴，赤诚善良。 | May you live this life fully, sincere and kind.',
  ],
  [
    '千言万语，抵不过一句平安。 | A thousand words can\'t outweigh one wish: stay safe.',
    '愿你身体健康，无病无灾。 | May you be healthy, free from illness and harm.',
    '愿你所求皆安，所念皆甜。 | May all you seek be peaceful, all you love be sweet.',
    '愿你身边人，都平平安安。 | May all who stand beside you be safe and well.',
    '愿你遇事有解，遇难有援。 | May every trouble find a way, every need a helping hand.',
    '愿你的信箱里，常有好消息。 | May your mailbox keep bringing good news.',
    '愿你在转角，与惊喜撞个满怀。 | May you meet a sweet surprise just around the corner.',
    '愿你岁岁平安，年年有余欢。 | May you stay safe each year, with joy overflowing.',
  ],
];

/**
 * 判断一组旧版纯中文祝福行是否正好是本地祝福库中的某一套（用于升级为双语版自动文案）。
 */
export function isLegacyChineseLibraryBlessing(lines = []) {
  if (!Array.isArray(lines) || !lines.length) return false;
  if (lines.some((line) => /[|｜]/.test(String(line)))) return false;
  const joined = lines.map((line) => parseBlessingLine(line).zh).join('\n');
  return BLESSING_LIBRARY.some((set) => set.map((line) => parseBlessingLine(line).zh).join('\n') === joined);
}

/**
 * 从本地祝福库随机挑一套，尽量避开 avoidText（当前已显示的文案）。
 */
export function pickRandomBlessingLines(avoidText = '', random = Math.random) {
  const avoid = String(avoidText || '').trim();
  const pool = BLESSING_LIBRARY.filter((lines) => lines.join('\n') !== avoid);
  const candidates = pool.length ? pool : BLESSING_LIBRARY;
  const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  return [...candidates[index]];
}
