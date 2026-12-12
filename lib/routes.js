/**
 * The plugin's local HTTP API. The page calls it with fetch() from the same
 * origin, so no RPC plumbing or extra server is involved.
 *
 * The Web carrier answers resource routes with GET/HEAD only, so this API
 * registers a raw request handler and speaks Node's HTTP directly.
 */

import { readFile } from 'node:fs/promises'
import { ApiError, withTimeout } from './http.js'
import { normalizeBrief } from './brief.js'
import { currentModel, generateJson } from './llm.js'
import { buildDay, buildPacking, buildSkeleton } from './plan.js'
import { lookupWeather } from './weather.js'

export const API_PREFIX = '/travel-guide/api'
export const VERSION = '0.5.2'

const GENERATION_TIMEOUT_MS = 240000
const STEP_TIMEOUT_MS = 150000
const TOTAL_DEADLINE_MS = 480000
const WEATHER_TIMEOUT_MS = 30000
const BODY_LIMIT = 512 * 1024
let activeRun = null

const HOT_FALLBACK = ['成都', '重庆', '上海', '西安', '大理']
const HOT_CANDIDATES = ['北京', '上海', '成都', '重庆', '西安', '杭州', '大理', '丽江', '三亚', '厦门', '广州', '南京', '长沙', '青岛', '哈尔滨', '昆明', '桂林', '苏州', '武汉', '洛阳', '敦煌', '张家界']
const HOT_SOURCES = ['https://www.mafengwo.cn/mdd/', 'https://you.ctrip.com/']
const HOT_TTL_MS = 6 * 60 * 60 * 1000
let hotCache = null

/**
 * 热门目的地：优先从旅游站点抓取当前热门的国内目的地，失败则回退到固定列表。
 * 只要网络或对方页面不可用，就一定要返回兜底内容，不能阻塞首页。
 */
function shiftDate(dateText, offset) {
  const base = new Date(`${String(dateText).slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(base.getTime())) return ''
  base.setUTCDate(base.getUTCDate() + offset)
  return base.toISOString().slice(0, 10)
}

const POPULAR_ROUTES = [
  { name: '川西大环线', kind: 'drive', cities: ['成都', '康定', '新都桥', '雅江', '理塘', '稻城亚丁', '丹巴', '四姑娘山'], spots: ['折多山', '理塘毛垭草原', '稻城亚丁', '牛奶海', '甲居藏寨', '四姑娘山'] },
  { name: '川西小环线', kind: 'drive', cities: ['成都', '都江堰', '四姑娘山', '丹巴', '新都桥', '康定', '泸定', '雅安'], spots: ['四姑娘山', '甲居藏寨', '新都桥', '折多山', '泸定桥'] },
  { name: '青甘大环线', kind: 'drive', cities: ['西宁', '青海湖', '茶卡', '大柴旦', '敦煌', '嘉峪关', '张掖', '祁连', '门源'], spots: ['青海湖', '茶卡盐湖', '翡翠湖', '莫高窟', '鸣沙山', '七彩丹霞', '卓尔山', '门源油菜花'] },
  { name: '新疆伊犁环线', kind: 'drive', cities: ['乌鲁木齐', '赛里木湖', '伊宁', '那拉提', '巴音布鲁克', '独库公路'], spots: ['赛里木湖', '果子沟大桥', '那拉提草原', '巴音布鲁克九曲十八弯'] },
  { name: '独库公路', kind: 'drive', cities: ['独山子', '乔尔玛', '那拉提', '巴音布鲁克', '库车'], spots: ['独库公路', '乔尔玛烈士陵园', '那拉提草原', '天山大峡谷'] },
  { name: '海南环岛', kind: 'drive', cities: ['海口', '文昌', '万宁', '三亚', '东方', '儋州'], spots: ['骑楼老街', '蜈支洲岛', '亚龙湾', '天涯海角', '棋子湾'] },
  { name: '云南大环线', kind: 'drive', cities: ['昆明', '大理', '丽江', '香格里拉', '泸沽湖'], spots: ['洱海', '玉龙雪山', '虎跳峡', '普达措', '泸沽湖'] },
  { name: '呼伦贝尔环线', kind: 'drive', cities: ['海拉尔', '额尔古纳', '恩和', '室韦', '满洲里'], spots: ['莫日格勒河', '白桦林', '室韦口岸', '呼伦湖'] },
  { name: '西北大环线', kind: 'drive', cities: ['兰州', '张掖', '嘉峪关', '敦煌', '大柴旦', '茶卡', '西宁'], spots: ['七彩丹霞', '嘉峪关关城', '莫高窟', '鸣沙山', '翡翠湖', '青海湖'] },
  { name: '甘南川北', kind: 'drive', cities: ['兰州', '夏河', '郎木寺', '若尔盖', '九寨沟', '松潘', '成都'], spots: ['拉卜楞寺', '扎尕那', '花湖', '九寨沟', '黄龙'] },
  { name: '川藏南线', kind: 'drive', cities: ['成都', '雅安', '康定', '理塘', '巴塘', '芒康', '左贡', '八宿', '波密', '林芝', '拉萨'], spots: ['折多山', '怒江七十二拐', '然乌湖', '米堆冰川', '鲁朗林海', '布达拉宫'] },
  { name: '川藏北线', kind: 'drive', cities: ['成都', '丹巴', '道孚', '炉霍', '甘孜', '德格', '昌都', '丁青', '那曲', '拉萨'], spots: ['甲居藏寨', '色达', '德格印经院', '孜珠寺', '纳木错'] },
  { name: '青藏线', kind: 'drive', cities: ['西宁', '格尔木', '唐古拉山口', '那曲', '纳木错', '拉萨'], spots: ['青海湖', '茶卡盐湖', '可可西里', '唐古拉山口', '纳木错'] },
  { name: '新藏线', kind: 'drive', cities: ['拉萨', '日喀则', '萨嘎', '阿里', '叶城', '喀什'], spots: ['羊卓雍错', '珠峰大本营', '冈仁波齐', '玛旁雍错', '喀什老城'] },
  { name: '滇藏线', kind: 'drive', cities: ['昆明', '大理', '丽江', '香格里拉', '德钦', '芒康', '林芝', '拉萨'], spots: ['洱海', '玉龙雪山', '梅里雪山', '然乌湖', '布达拉宫'] },
  { name: '丙察察', kind: 'drive', cities: ['大理', '贡山', '丙中洛', '察瓦龙', '察隅', '然乌'], spots: ['怒江第一湾', '丙中洛', '察隅河谷', '然乌湖'] },
  { name: '北疆环线', kind: 'drive', cities: ['乌鲁木齐', '布尔津', '喀纳斯', '禾木', '克拉玛依', '赛里木湖', '伊宁'], spots: ['喀纳斯', '禾木村', '五彩滩', '魔鬼城', '赛里木湖'] },
  { name: '南疆环线', kind: 'drive', cities: ['乌鲁木齐', '吐鲁番', '库尔勒', '库车', '喀什', '塔县', '和田'], spots: ['火焰山', '库车大峡谷', '喀什老城', '白沙湖', '帕米尔高原'] },
  { name: '河西走廊', kind: 'drive', cities: ['兰州', '武威', '张掖', '酒泉', '嘉峪关', '敦煌'], spots: ['雷台汉墓', '七彩丹霞', '嘉峪关关城', '莫高窟', '鸣沙山'] },
  { name: '贵州环线', kind: 'drive', cities: ['贵阳', '安顺', '兴义', '荔波', '凯里', '镇远', '贵阳'], spots: ['黄果树', '万峰林', '小七孔', '西江千户苗寨', '镇远古镇'] },
  { name: '黔东南', kind: 'drive', cities: ['贵阳', '凯里', '雷山', '榕江', '从江', '肇兴'], spots: ['西江千户苗寨', '郎德上寨', '加榜梯田', '肇兴侗寨'] },
  { name: '皖南川藏线', kind: 'drive', cities: ['宣城', '宁国', '泾县', '黄山'], spots: ['青龙湾', '储家滩', '桃岭公路', '查济古村'] },
  { name: '太行山环线', kind: 'drive', cities: ['郑州', '焦作', '陵川', '长治', '林州', '安阳'], spots: ['云台山', '王莽岭', '太行大峡谷', '红旗渠'] },
  { name: '山东半岛', kind: 'drive', cities: ['济南', '青岛', '威海', '烟台', '蓬莱'], spots: ['栈桥', '八大关', '成山头', '蓬莱阁'] },
  { name: '福建海岸', kind: 'drive', cities: ['福州', '平潭', '泉州', '厦门', '漳州', '东山'], spots: ['平潭岛', '开元寺', '鼓浪屿', '东山岛'] },
  { name: '广西边境', kind: 'drive', cities: ['南宁', '崇左', '大新', '靖西', '百色'], spots: ['德天瀑布', '明仕田园', '通灵大峡谷', '鹅泉'] },
  { name: '云南滇西', kind: 'drive', cities: ['昆明', '大理', '腾冲', '瑞丽', '芒市'], spots: ['洱海', '和顺古镇', '热海', '一寨两国'] },
  { name: '泸沽湖环线', kind: 'drive', cities: ['丽江', '宁蒗', '泸沽湖', '西昌'], spots: ['泸沽湖', '里格半岛', '草海', '邛海'] },
  { name: '坝上草原', kind: 'drive', cities: ['北京', '承德', '围场', '乌兰布统', '赤峰'], spots: ['避暑山庄', '塞罕坝', '乌兰布统草原', '公主湖'] },
  { name: '东北环线', kind: 'drive', cities: ['哈尔滨', '漠河', '北极村', '满洲里', '呼伦贝尔', '长春'], spots: ['中央大街', '北极村', '国门', '莫日格勒河'] },
  { name: '西藏阿里', kind: 'drive', cities: ['拉萨', '日喀则', '萨嘎', '普兰', '札达', '狮泉河'], spots: ['珠峰', '玛旁雍错', '古格王朝', '札达土林'] }
]

const routeCache = new Map()

async function analyzeRouteWithLlm(ctx, name) {
  if (routeCache.has(name)) return routeCache.get(name)
  const raw = await generateJson(ctx, {
    system: '你是中国自驾路线专家。只输出一个 JSON 对象，不要解释。格式：{"name":"路线名","cities":["途经城市或节点"],"spots":["代表景点"]}。cities 6–10 个，spots 5–8 个，必须真实存在。',
    prompt: `路线名：${name}。请给出它的标准途经节点与代表景点。`,
    maxTokens: 1200,
    validate: (value) => value && Array.isArray(value.cities) && value.cities.length >= 3,
    signal: AbortSignal.timeout(20000),
  })
  const route = {
    name: String(raw.name || name).slice(0, 40),
    kind: 'drive',
    cities: raw.cities.map((x) => String(x).slice(0, 20)).filter(Boolean).slice(0, 10),
    spots: Array.isArray(raw.spots) ? raw.spots.map((x) => String(x).slice(0, 20)).filter(Boolean).slice(0, 8) : [],
    source: 'llm',
  }
  routeCache.set(name, route)
  return route
}

function matchRoute(name) {
  const text = String(name || '')
  if (!text) return null
  const exact = POPULAR_ROUTES.find((route) => text.includes(route.name))
  if (exact) return exact
  // 「新疆环线」这类简称：去掉后缀再模糊匹配
  if (/环线|公路|线路|大道/.test(text)) {
    const stem = text.replace(/大环线|小环线|环线|公路|线路|大道/g, '').trim()
    if (stem.length >= 2) {
      return POPULAR_ROUTES.find((route) => route.name.includes(stem)) || null
    }
  }
  return null
}

const REGION_ALIASES = {
  川渝: ['四川', '重庆'], 云贵川: ['云南', '贵州', '四川'], 江浙沪: ['江苏', '浙江', '上海'],
  京津冀: ['北京', '天津', '河北'], 东三省: ['辽宁', '吉林', '黑龙江'], 两广: ['广东', '广西'],
  陕甘宁: ['陕西', '甘肃', '宁夏'], 川西: ['甘孜', '阿坝'], 甘青: ['甘肃', '青海'],
  大西北: ['陕西', '甘肃', '青海', '宁夏', '新疆'], 西北: ['陕西', '甘肃', '青海', '宁夏', '新疆'],
  西南: ['四川', '云南', '贵州', '重庆'], 华南: ['广东', '广西', '海南'], 华东: ['上海', '江苏', '浙江', '安徽'],
}

const PROVINCES = ['北京', '天津', '上海', '重庆', '河北', '山西', '辽宁', '吉林', '黑龙江', '江苏', '浙江', '安徽', '福建', '江西', '山东', '河南', '湖北', '湖南', '广东', '海南', '四川', '贵州', '云南', '陕西', '甘肃', '青海', '台湾', '内蒙古', '广西', '西藏', '宁夏', '新疆', '香港', '澳门']

const KNOWN_CITIES = new Set(('北京 上海 天津 重庆 石家庄 太原 呼和浩特 沈阳 长春 哈尔滨 南京 杭州 合肥 福州 南昌 济南 郑州 武汉 长沙 广州 南宁 海口 成都 贵阳 昆明 拉萨 西安 兰州 西宁 银川 乌鲁木齐 深圳 珠海 汕头 佛山 东莞 中山 惠州 江门 湛江 肇庆 苏州 无锡 常州 南通 徐州 扬州 镇江 泰州 盐城 连云港 淮安 宿迁 温州 宁波 绍兴 嘉兴 湖州 金华 台州 舟山 丽水 衢州 芜湖 蚌埠 黄山 厦门 泉州 漳州 龙岩 三明 南平 莆田 宁德 九江 赣州 景德镇 上饶 宜春 吉安 抚顺 大连 鞍山 丹东 锦州 营口 盘锦 吉林 延边 齐齐哈尔 牡丹江 佳木斯 大庆 洛阳 开封 安阳 新乡 焦作 南阳 许昌 平顶山 商丘 信阳 宜昌 襄阳 十堰 荆州 黄石 孝感 岳阳 张家界 常德 衡阳 株洲 湘潭 郴州 桂林 柳州 北海 梧州 阳朔 三亚 儋州 文昌 万宁 东方 大理 丽江 香格里拉 西双版纳 景洪 腾冲 普洱 泸沽湖 稻城 亚丁 康定 丹巴 四姑娘山 都江堰 乐山 峨眉山 九寨沟 黄龙 若尔盖 郎木寺 夏河 敦煌 嘉峪关 张掖 酒泉 武威 天水 平凉 布尔津 喀纳斯 禾木 伊宁 那拉提 巴音布鲁克 赛里木湖 库尔勒 喀什 阿克苏 吐鲁番 哈密 库车 独山子 呼伦贝尔 海拉尔 满洲里 额尔古纳 漠河 北极村 乌兰布统 承德 秦皇岛 北戴河 平遥 大同 五台山 泰安 曲阜 烟台 威海 蓬莱 青岛 日照 临沂 潍坊 淄博 香港 澳门 台北 高雄 垦丁 花莲 婺源 黄山 恩施 武隆 婺源 镇远 荔波 兴义 凯里 肇兴 宁德 平潭 东山 崇左 靖西 百色 德天 腾冲 瑞丽 芒市 香格里拉 德钦 梅里雪山 察隅 然乌 林芝 波密 八宿 左贡 芒康 巴塘 理塘 雅江 新都桥 泸定 雅安 映秀 卧龙 汶川 茂县 松潘 红原 阿坝 甘孜 德格 色达 炉霍 道孚 新龙 白玉 乡城 得荣 盐井 德钦 香格里拉 石家庄 唐山 秦皇岛 邯郸 邢台 保定 张家口 承德 沧州 廊坊 衡水 太原 大同 阳泉 长治 晋城 朔州 晋中 运城 忻州 临汾 吕梁 包头 乌海 赤峰 通辽 鄂尔多斯 呼伦贝尔 巴彦淖尔 乌兰察布 兴安盟 锡林郭勒 阿拉善 鞍山 抚顺 本溪 丹东 锦州 营口 阜新 辽阳 盘锦 铁岭 朝阳 葫芦岛 四平 辽源 通化 白山 松原 白城 延边 齐齐哈尔 鸡西 鹤岗 双鸭山 大庆 伊春 佳木斯 七台河 牡丹江 黑河 绥化 大兴安岭 无锡 徐州 常州 南通 连云港 淮安 盐城 扬州 镇江 泰州 宿迁 宁波 温州 嘉兴 湖州 绍兴 金华 衢州 舟山 台州 丽水 合肥 芜湖 蚌埠 淮南 马鞍山 淮北 铜陵 安庆 黄山 滁州 阜阳 宿州 六安 亳州 池州 宣城 莆田 三明 泉州 漳州 南平 龙岩 宁德 景德镇 萍乡 九江 新余 鹰潭 赣州 吉安 宜春 抚州 上饶 淄博 枣庄 东营 烟台 潍坊 济宁 泰安 威海 日照 临沂 德州 聊城 滨州 菏泽 开封 洛阳 平顶山 安阳 鹤壁 新乡 焦作 濮阳 许昌 漯河 三门峡 南阳 商丘 信阳 周口 驻马店 济源 黄石 十堰 宜昌 襄阳 鄂州 荆门 孝感 荆州 黄冈 咸宁 随州 恩施 仙桃 潜江 天门 神农架 株洲 湘潭 衡阳 邵阳 岳阳 常德 张家界 益阳 郴州 永州 怀化 娄底 湘西 韶关 珠海 汕头 佛山 江门 湛江 茂名 肇庆 惠州 梅州 汕尾 河源 阳江 清远 东莞 中山 潮州 揭阳 云浮 柳州 桂林 梧州 北海 防城港 钦州 贵港 玉林 百色 贺州 河池 来宾 崇左 三沙 儋州 自贡 攀枝花 泸州 德阳 绵阳 广元 遂宁 内江 乐山 南充 眉山 宜宾 广安 达州 雅安 巴中 资阳 阿坝 甘孜 凉山 六盘水 遵义 安顺 毕节 铜仁 黔西南 黔东南 黔南 曲靖 玉溪 保山 昭通 普洱 临沧 楚雄 红河 文山 德宏 怒江 迪庆 拉萨 日喀则 昌都 林芝 山南 那曲 阿里 铜川 宝鸡 咸阳 渭南 延安 汉中 榆林 安康 商洛 嘉峪关 金昌 白银 天水 武威 张掖 平凉 酒泉 庆阳 定西 陇南 临夏 甘南 海东 海北 黄南 海南州 果洛 玉树 海西 石嘴山 吴忠 固原 中卫 克拉玛依 吐鲁番 哈密 昌吉 博尔塔拉 巴音郭楞 阿克苏 克孜勒苏 喀什 和田 伊犁 塔城 阿勒泰 石河子 阿拉尔 图木舒克 五家渠 北屯 铁门关 双河 可克达拉 昆玉 胡杨河 新星 台北 高雄 台中 台南 新北 桃园 基隆 新竹 嘉义 花莲 台东 宜兰 屏东 澎湖 金门 马祖').split(/\s+/).filter(Boolean))

const validateCache = new Map()

async function validatePlace(name) {
  const text = String(name || '').trim()
  if (!text) return { ok: false, reason: 'empty' }
  if (PROVINCES.includes(text)) return { ok: true, kind: 'province', name: text }
  if (REGION_ALIASES[text]) return { ok: true, kind: 'region', name: text, cities: REGION_ALIASES[text] }
  const route = matchRoute(text)
  if (route) return { ok: true, kind: 'route', name: route.name, cities: route.cities }
  if (KNOWN_CITIES.has(text)) return { ok: true, kind: 'city', name: text, admin1: '' }
  // 「稻城亚丁」「四姑娘山镇」这类：包含已知地名即可
  const fuzzy = [...KNOWN_CITIES].find((city) => city.length >= 2 && (text.includes(city) || city.includes(text)))
  if (fuzzy) return { ok: true, kind: 'city', name: fuzzy, admin1: '' }
  const stripped = text.replace(/(自治州|自治县|地区|盟|市|县|区)$/u, '').trim()
  if (stripped && stripped !== text) {
    if (KNOWN_CITIES.has(stripped)) return { ok: true, kind: 'city', name: stripped, admin1: '' }
    const strippedFuzzy = [...KNOWN_CITIES].find((city) => city.length >= 2 && city.includes(stripped))
    if (strippedFuzzy) return { ok: true, kind: 'city', name: strippedFuzzy, admin1: '' }
  }
  if (validateCache.has(text)) return validateCache.get(text)
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text)}&count=5&language=zh&format=json`
    const response = await fetch(url, { signal: AbortSignal.timeout(4000) })
    if (response.ok) {
      const data = await response.json()
      const hit = (data.results || []).find((item) => item && item.country_code === 'CN')
      if (hit) {
        const result = { ok: true, kind: 'city', name: hit.name || text, admin1: hit.admin1 || '' }
        validateCache.set(text, result)
        return result
      }
    }
  } catch {
    // 网络失败：不要写成「未识别」，也不要缓存，交给页面提示重试
    return { ok: false, reason: 'network' }
  }
  return { ok: false, reason: 'not-found' }
}

/** IP 定位：优先取中文城市名（pconline），失败再用 ipwho.is 兜底。 */
const EN_TO_CN = {
  Chengdu: '成都', Beijing: '北京', Shanghai: '上海', Chongqing: '重庆', "Xi'an": '西安', Hangzhou: '杭州',
  Shenzhen: '深圳', Guangzhou: '广州', Kunming: '昆明', Wuhan: '武汉', Nanjing: '南京', Suzhou: '苏州',
  Changsha: '长沙', Qingdao: '青岛', Xiamen: '厦门', Sanya: '三亚', Harbin: '哈尔滨', Dali: '大理',
  Lijiang: '丽江', Tianshui: '天水', Lanzhou: '兰州', Xian: '西安', Urumqi: '乌鲁木齐', Lhasa: '拉萨'
}

async function ipFromPconline() {
  try {
    const response = await fetch('https://whois.pconline.com.cn/ipJson.jsp?json=true', {
      signal: AbortSignal.timeout(2500),
      headers: { 'user-agent': 'dsh-travel-guide/0.5' },
    })
    const buffer = await response.arrayBuffer()
    for (const encoding of ['gbk', 'utf-8']) {
      try {
        const text = new TextDecoder(encoding).decode(buffer)
        const match = text.match(/\{[\s\S]*\}/)
        if (!match) continue
        const data = JSON.parse(match[0])
        if (data && data.city) {
          const city = String(data.city).replace(/市$/, '').trim()
          if (city) return { city, source: 'pconline' }
        }
      } catch {
        // 换下一种编码
      }
    }
  } catch {
    // 换下一个服务
  }
  return null
}

async function ipFromIpwho() {
  try {
    const response = await fetch('https://ipwho.is/', {
      signal: AbortSignal.timeout(2500),
      headers: { 'user-agent': 'dsh-travel-guide/0.5' },
    })
    if (!response.ok) return null
    const data = await response.json()
    if (!data || data.success === false) return null
    const raw = data.city || data.region || ''
    const city = EN_TO_CN[raw] || raw
    return city ? { city, source: 'ipwho' } : null
  } catch {
    return null
  }
}

async function ipFromIpapi() {
  try {
    const response = await fetch('https://ipapi.co/json/', {
      signal: AbortSignal.timeout(2500),
      headers: { 'user-agent': 'dsh-travel-guide/0.5' },
    })
    if (!response.ok) return null
    const data = await response.json()
    if (!data || data.error) return null
    const raw = data.city || data.region || ''
    const city = EN_TO_CN[raw] || raw
    return city ? { city, source: 'ipapi' } : null
  } catch {
    return null
  }
}

/** IP 定位：多家服务并行，按出现次数取多数，降低单一服务把出口 IP 判错城市的影响。 */
async function locateByIp() {
  const settled = await Promise.allSettled([ipFromPconline(), ipFromIpwho(), ipFromIpapi()])
  const hits = settled
    .filter((item) => item.status === 'fulfilled' && item.value && item.value.city)
    .map((item) => item.value)
  if (!hits.length) return null
  const counts = new Map()
  hits.forEach((hit) => counts.set(hit.city, (counts.get(hit.city) || 0) + 1))
  const [city] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
  return { city, text: city, sources: hits.map((hit) => hit.source).join('+') }
}
/** 逆地理编码：把经纬度换成「城市 · 区县」。 */
async function reverseGeocode(lat, lon) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=zh-CN&zoom=14`
  const response = await fetch(url, {
    signal: AbortSignal.timeout(2500),
    headers: { 'user-agent': 'dsh-travel-guide/0.2 (local trip planner)' },
  })
  if (!response.ok) return null
  const data = await response.json()
  const a = data.address || {}
  const city = a.city || a.town || a.county || a.state || ''
  const district = a.city_district || a.district || a.suburb || a.county || ''
  const text = city && district && city !== district ? `${city} · ${district}` : (city || district || data.display_name || '')
  return text ? { city, district, text, source: 'gps' } : null
}

async function hotDestinations() {  if (hotCache && Date.now() - hotCache.at < HOT_TTL_MS) return hotCache.data
  for (const source of HOT_SOURCES) {
    try {
      const response = await fetch(source, {
        signal: AbortSignal.timeout(2500),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; dsh-travel-guide/0.2)' },
      })
      if (!response.ok) continue
      const html = await response.text()
      const hits = HOT_CANDIDATES
        .filter((name) => html.includes(name))
        .sort((a, b) => html.indexOf(a) - html.indexOf(b))
      const picked = [...new Set(hits)].slice(0, 6)
      if (picked.length >= 3) {
        const data = { items: picked, source, live: true }
        hotCache = { at: Date.now(), data }
        return data
      }
    } catch {
      // 网络不可用，继续尝试下一个来源
    }
  }
  const data = { items: HOT_FALLBACK, source: 'fallback', live: false }
  hotCache = { at: Date.now(), data }
  return data
}

function modelLabel(ctx) {
  const { provider, model } = currentModel(ctx)
  return provider && model ? `${provider} / ${model}` : null
}

function send(res, status, data) {
  const text = JSON.stringify(data)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(text)
}

async function readNodeBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > BODY_LIMIT) throw new ApiError('body-too-large', '请求内容过大')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text.trim()) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new ApiError('bad-json', '请求内容不是合法 JSON')
  }
}

async function dispatch({ method, path, body, signal, query }, ctx) {
  if (method === 'GET' && (path === '/' || path === '/health')) {
    return { status: 200, data: { ok: true, version: VERSION, model: modelLabel(ctx) } }
  }
  if (method === 'GET' && path === '/validate') {
    const name = query?.get('name') || ''
    return { status: 200, data: await validatePlace(name) }
  }
  if (method === 'GET' && path === '/route') {
    const name = String(query?.get('name') || '').trim()
    let route = matchRoute(name)
    // 只有「像路线」的名字才联网分析；普通城市名（杭州、成都）不推荐路线
    const looksLikeRoute = /环线|线路|公路|环岛|古道|走廊|大道|大环线|小环线/.test(name) || (name.length >= 3 && /线$/.test(name))
    if (!route && looksLikeRoute) {
      try {
        route = await analyzeRouteWithLlm(ctx, name)
      } catch {
        route = null
      }
    }
    return { status: 200, data: { ok: true, route } }
  }
  if (method === 'GET' && path === '/locate') {
    try {
      const data = await locateByIp()
      return { status: 200, data: data ? { ok: true, ...data } : { ok: false, reason: 'ip-lookup-failed' } }
    } catch (error) {
      return { status: 200, data: { ok: false, reason: error instanceof Error ? error.message : String(error) } }
    }
  }
  if (method === 'GET' && path === '/locate/geo') {
    const lat = Number(query?.get('lat'))
    const lon = Number(query?.get('lon'))
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return { status: 200, data: { ok: false, reason: 'missing-coordinates' } }
    }
    try {
      const data = await reverseGeocode(lat, lon)
      return { status: 200, data: data ? { ok: true, ...data } : { ok: false, reason: 'reverse-failed' } }
    } catch (error) {
      return { status: 200, data: { ok: false, reason: error instanceof Error ? error.message : String(error) } }
    }
  }
  if (method === 'GET' && path === '/hot') {
    return { status: 200, data: await hotDestinations() }
  }
  if (method === 'GET' && path === '/sample') {
    try {
      const text = await readFile(new URL('../examples/sample-trip.json', import.meta.url), 'utf8')
      return { status: 200, data: { ...JSON.parse(text), ok: true } }
    } catch (error) {
      throw new ApiError('no-sample', `示例行程读取失败：${error instanceof Error ? error.message : String(error)}`, 404)
    }
  }
  if (method === 'GET' && (path === '/app' || path === '/app/')) {
    try {
      const html = await readFile(new URL('../web/app.html', import.meta.url), 'utf8')
      return { status: 200, raw: html, contentType: 'text/html; charset=utf-8' }
    } catch (error) {
      throw new ApiError('no-app', `页面读取失败：${error instanceof Error ? error.message : String(error)}`, 500)
    }
  }
  if (method === 'GET' && path === '/progress') {
    return { status: 200, data: { ok: true, run: activeRun } }
  }
  if (method !== 'POST') {
    return { status: 405, data: { ok: false, error: { code: 'method-not-allowed', message: '这个接口只接受 POST' } } }
  }
  if (path === '/skeleton') {
    const brief = normalizeBrief(body.brief)
    if (!brief.destination) throw new ApiError('missing-destination', '先告诉我目的地，哪怕是「青甘大环线」这样的大范围。')
    const skeleton = await buildSkeleton(ctx, brief, withTimeout(GENERATION_TIMEOUT_MS, signal))
    return { status: 200, data: { ok: true, model: modelLabel(ctx), brief, ...skeleton } }
  }
  if (method === 'POST' && path === '/generate') {
    const brief = normalizeBrief(body.brief)
    const startedAt = Date.now()
    const runId = `${startedAt.toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    activeRun = { id: runId, startedAt, stage: 'skeleton', day: 0, total: brief.daysMax || brief.daysMin || 0, updatedAt: startedAt }
    const touch = (patch) => { if (activeRun && activeRun.id === runId) activeRun = { ...activeRun, ...patch, updatedAt: Date.now() } }
    try {
      const skeleton = await buildSkeleton(ctx, brief, withTimeout(STEP_TIMEOUT_MS))
      const plan = skeleton.plans[0]
      touch({ stage: 'days', total: plan.days })
      const days = []
      // 两天一批并发，缩短总时长；批内失败不拖垮整批
      for (let start = 1; start <= plan.days; start += 2) {
        const batch = [start, start + 1].filter((i) => i <= plan.days)
        touch({ day: start })
        const settled = await Promise.allSettled(batch.map((i) => buildDay(ctx, brief, plan, i, withTimeout(STEP_TIMEOUT_MS))))
        settled.forEach((item, offset) => {
          const index = batch[offset]
          if (item.status === 'fulfilled') days[index - 1] = item.value
        })
        const failed = settled.filter((x) => x.status === 'rejected')
        if (failed.length === settled.length && !days.some(Boolean)) {
          throw failed[0].reason || new Error('每天的内容都没能生成')
        }
        if (Date.now() - startedAt > TOTAL_DEADLINE_MS) throw new Error('生成超时：模型响应太慢，请稍后重试')
      }
      if (days.filter(Boolean).length < plan.days) {
        throw new Error(`只生成了 ${days.filter(Boolean).length}/${plan.days} 天，请重试`)
      }
      touch({ stage: 'weather' })
      for (let i = 0; i < days.length; i += 1) {
        const day = days[i]
        if (!day || !brief.startDate || !day.city) continue
        try {
          const date = shiftDate(brief.startDate, i)
          const weather = await lookupWeather(day.city, date, {
            lat: day.lat,
            lon: day.lon,
            signal: withTimeout(WEATHER_TIMEOUT_MS),
          })
          if (weather) day.weather = weather
        } catch {
          // 天气失败不影响行程
        }
      }
      touch({ stage: 'packing' })
      const packing = await buildPacking(ctx, brief, plan, withTimeout(STEP_TIMEOUT_MS))
      touch({ stage: 'done' })
      return { status: 200, data: { ok: true, title: skeleton.title, plan, days, packing } }
    } finally {
      if (activeRun && activeRun.id === runId) activeRun = null
    }
  }
  if (method === 'POST' && path === '/check-booking') {
    const brief = normalizeBrief(body.brief)
    const text = String(body.text || '').slice(0, 600)
    const days = Array.isArray(body.days) ? body.days.slice(0, 10) : []
    const result = await generateJson(ctx, {
      system: '你是行程核对助手。只输出一个 JSON 对象，不要解释、不要 Markdown。',
      prompt: [
        '用户已预订交通 / 酒店，原文如下：',
        text,
        '',
        '当前行程（每天标题与当天前 3 条时间线）：',
        JSON.stringify(days),
        '',
        `出发日期：${brief.startDate || '未知'}；天数：${brief.daysMin}–${brief.daysMax}；人数：${brief.peopleTotal}。`,
        '请判断：按这个抵达 / 出发时间去执行现有行程，是否会发生冲突（例如抵达太晚导致当天景点无法完成、离开太早导致最后一天安排不下）。',
        '输出 JSON：{"type":"flight|train|hotel","code":"","depTime":"HH:MM","arrTime":"HH:MM","price":0,"hotelName":"","pricePerNight":0,"conflict":false,"reason":"一句话说明"}',
      ].join('\n'),
      maxTokens: 1200,
      validate: (value) => value && typeof value === 'object' && typeof value.conflict === 'boolean',
      signal: AbortSignal.timeout(60000),
    })
    return {
      status: 200,
      data: {
        ok: true,
        booking: {
          type: result.type || '',
          code: result.code || '',
          depTime: result.depTime || '',
          arrTime: result.arrTime || '',
          price: Number(result.price) || 0,
          hotelName: result.hotelName || '',
          pricePerNight: Number(result.pricePerNight) || 0,
        },
        conflict: Boolean(result.conflict),
        reason: result.reason || '',
      },
    }
  }
  if (method === 'POST' && path === '/modify') {
    const brief = normalizeBrief(body.brief)
    const days = Array.isArray(body.days) ? body.days : []
    const instruction = String(body.instruction || '').slice(0, 400)
    if (!days.length || !instruction) throw new ApiError('missing-input', '缺少当前行程或修改要求')
    const current = days.slice(0, 12).map((d) => ({
      title: d.title,
      wx: d.wx,
      hotel: d.hotel,
      spots: d.spots,
      food: d.food,
      tl: Array.isArray(d.tl) ? d.tl.slice(0, 12) : [],
    }))
    const raw = await generateJson(ctx, {
      system: '你是行程编辑助手。只输出一个 JSON 对象，不要解释、不要 Markdown 代码块。',
      prompt: [
        `用户要求：${instruction}`,
        '',
        '当前行程（每天：标题 / 天气 / 住宿 / 当日安排 / 美食 / 时间线）：',
        JSON.stringify(current, null, 1),
        '',
        `行程天数固定为 ${days.length} 天，不要增删天数；出发日期 ${brief.startDate || '未知'}。`,
        '只改用户要求涉及的部分，其它天保持原样；时间线每条是四元数组 [时间, 内容, 路况/说明, 费用]，时间用 HH:MM。',
        '每日活动安排在 07:00–21:30 之间，最晚不超过 22:00；不要出现凌晨或深夜条目。用户说过「不要太晚」时，21:00 前结束当天安排。',
        '如果用户要求与现有行程冲突，在 summary 里说明你做了哪些取舍。',
        '输出 JSON：{"summary":"一句话说明改了什么","days":[{"title":"","wx":"","hotel":"","spots":"","food":"","tl":[["08:00","出发","",""]],"carry":"","why":""}]}',
      ].join('\n'),
      maxTokens: 8000,
      validate: (value) => value && Array.isArray(value.days) && value.days.length === days.length && value.days.every((d) => d && typeof d.title === 'string' && Array.isArray(d.tl)),
      signal: withTimeout(GENERATION_TIMEOUT_MS),
    })
    return { status: 200, data: { ok: true, summary: raw.summary || '', days: raw.days } }
  }
  if (path === '/day') {
    const brief = normalizeBrief(body.brief)
    const plan = body.plan && typeof body.plan === 'object' ? body.plan : null
    const dayIndex = Math.round(Number(body.dayIndex))
    if (!plan || !Array.isArray(plan.route) || plan.route.length === 0) {
      throw new ApiError('missing-plan', '缺少路线骨架，请先回到上一步选择方案。')
    }
    if (!Number.isFinite(dayIndex) || dayIndex < 1 || dayIndex > 30) {
      throw new ApiError('bad-day', '天数不合法')
    }
    const day = await buildDay(ctx, brief, plan, dayIndex, withTimeout(GENERATION_TIMEOUT_MS, signal))
    return { status: 200, data: { ok: true, day } }
  }
  if (path === '/packing') {
    const brief = normalizeBrief(body.brief)
    const plan = body.plan && typeof body.plan === 'object' ? body.plan : null
    const packing = await buildPacking(ctx, brief, plan, withTimeout(GENERATION_TIMEOUT_MS, signal))
    return { status: 200, data: { ok: true, ...packing } }
  }
  if (path === '/weather') {
    const weather = await lookupWeather(body.city, body.date, {
      lat: body.lat,
      lon: body.lon,
      signal: withTimeout(WEATHER_TIMEOUT_MS, signal),
    })
    return { status: 200, data: { ok: true, weather } }
  }
  throw new ApiError('not-found', `没有这个接口：${path}`, 404)
}

export async function handleNodeRequest(req, res, ctx) {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  const path = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) || '/' : url.pathname
  try {
    const body = req.method === 'POST' ? await readNodeBody(req) : {}
    const result = await dispatch({ method: req.method, path, body, query: url.searchParams }, ctx)
    if (result.raw != null) {
      res.statusCode = result.status
      res.setHeader('content-type', result.contentType || 'text/html; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      res.end(result.raw)
      return
    }
    send(res, result.status, result.data)
  } catch (error) {
    if (error instanceof ApiError) {
      send(res, error.status, { ok: false, error: { code: error.code, message: error.message } })
    } else {
      const message = error instanceof Error ? error.message : String(error)
      send(res, 200, { ok: false, error: { code: 'internal', message } })
    }
  }
}

export { locateByIp, validatePlace }
