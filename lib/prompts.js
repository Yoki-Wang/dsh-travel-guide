/**
 * Prompt text. The model is asked for strict JSON, and each schema is shown as
 * a filled example because examples are followed more reliably than prose.
 */

import { describeBrief } from './brief.js'

const ROLE = '你是一位资深中国旅行规划师，擅长把一趟旅行拆成能照着执行的行程单。'
const OUTPUT_RULE = '你只输出一个 JSON 对象，不要输出任何解释、Markdown 代码块或多余文字。所有金额单位为人民币元，时间为 24 小时制（HH:MM）。'

const UNIVERSAL_RULES = [
  '先满足用户给定的天数、人数、交通方式、住宿要求与预算；信息缺失时按这个季节的常见情况假设，并在 warnings 里写明假设。',
  '严格遵守用户选定的「出行人群」与「旅行强度」限制；两者冲突时以人群限制为准。',
  '中老年行程要主动做高海拔预警：给出每晚海拔、症状识别、处理办法（吸氧、下撤到 2500 米以下）和最近卫生院/医院，写进 warnings 或当天的 tips。',
  '自驾每天行驶不超过 450 公里；电动车按可用续航的 70% 规划，每天不超过 320 公里，并给出充电点与充电分钟数。',
  '连续驾驶 2 小时要安排一次休息或换人；不要安排“早上出发、晚上才到”的超长途。',
  '环线尽量不走回头路；必须回头时在 detail 里说明原因。',
  '门票、住宿、吃饭给参考价，把握不大就在对应对象里把 estimate 标为 true；不要编造不存在的酒店或餐厅名称，可以用“XX 区域商务酒店”“XX 老字号面馆”这类写法。',
  '不要输出天气信息，天气由系统另外提供。',
]

const JSON_ONLY_REMINDER = '再次强调：只输出 JSON 对象本身。'

export const SKELETON_SYSTEM = [
  ROLE,
  OUTPUT_RULE,
  '这一步只做路线骨架：走哪几段、每天落脚在哪、每段多远开多久，不写景点细节。',
  ...UNIVERSAL_RULES,
  JSON_ONLY_REMINDER,
].join('\n')

export const DAY_SYSTEM = [
  ROLE,
  OUTPUT_RULE,
  '这一步只生成指定的一天，细节要能直接照着走：几点出发、怎么走、玩多久、多少钱、住哪里、带什么。',
  '不要重复前后两天已经安排过的内容；同一家酒店连住时按 schema 里的 sameAsPrevious 写法处理。',
  ...UNIVERSAL_RULES,
  JSON_ONLY_REMINDER,
].join('\n')

export const PACKING_SYSTEM = [
  '你是一位细心的旅行打包顾问。',
  OUTPUT_RULE,
  '按出行场景给出打包清单，分组成：证件与钱、电子与充电、衣物、洗护与药品、户外与应急。',
  '每一件写数量（例如“4 件”），并说明为什么带（note 一句话）。不要把一次性内衣裤、一次性袜子、酒精棉片、一次性床垫写进来，系统会按人数和天数单独补充。',
  JSON_ONLY_REMINDER,
].join('\n')

export function buildSkeletonPrompt(brief) {
  const dayHint = brief.daysMin === brief.daysMax
    ? `只给一个方案，天数必须是 ${brief.daysMin} 天。`
    : `给两个方案：label 分别为“紧凑 ${brief.daysMin} 天”和“舒适 ${brief.daysMax} 天”，天数分别是 ${brief.daysMin} 和 ${brief.daysMax} 天。`
  return [
    '【旅行需求】',
    describeBrief(brief),
    '',
    `【硬性约束】目的地必须是「${brief.destination || '未指定'}」，出发地是「${brief.origin || '未指定'}」。` +
      '不得替换成其它城市或省份；如果目的地是区域名（如川西、青甘、独库、洱海），路线必须落在这个区域内，出发地只能作为第一天起点出现。',
    '',
    '【任务】',
    `规划路线骨架。${dayHint}`,
    '每天的 km 和 hours 是当天从上一落脚点到下一落脚点的行驶距离与耗时（纯驾驶，不含游玩）。',
    'overnight 只写城镇名（例如“康定”“新都桥”），不要写酒店名、价格或 estimate 之类的字段。',
    'maxAltitude 是这个方案里最高的过夜海拔（米，整数），不是路过垭口的高度。',
    '如果用户是中老年，warnings 里必须写清最高过夜海拔、以及是否超过 2500 米；超过就给出替代走法（降低过夜海拔、改住低处）。',
    'warnings 写真正会影响行程的事：封路季节、需提前预约、高原反应、限行、超预算、天气风险。最多 5 条。',
    '',
    '【输出 JSON（字段类型照此）】',
    JSON.stringify({
      title: '青海湖 · 8 天自驾环线',
      plans: [
        {
          label: '舒适 8 天',
          days: 8,
          totalKm: 2050,
          maxAltitude: 3460,
          summary: '西宁进出、顺时针环线，最长一天 380 km；第 4 天在敦煌连住两晚。',
          route: [
            { day: 1, from: '西宁', to: '青海湖', km: 151, hours: 2.5, overnight: '青海湖', highlight: '日月山、倒淌河' },
            { day: 2, from: '青海湖', to: '茶卡', km: 160, hours: 2.5, overnight: '茶卡', highlight: '茶卡盐湖' },
          ],
          warnings: ['茶卡盐湖旺季排队约 1 小时，建议 8:30 前到'],
        },
      ],
    }, null, 2),
    '',
    'route 的条数必须等于该方案的 days；数字字段必须是数字，不要带单位。',
  ].join('\n')
}

export function buildDayPrompt(brief, plan, dayIndex) {
  const route = Array.isArray(plan.route) ? plan.route : []
  const leg = route.find((item) => Number(item.day) === dayIndex) ?? {}
  const before = route.find((item) => Number(item.day) === dayIndex - 1)
  const after = route.find((item) => Number(item.day) === dayIndex + 1)
  const example = {
    day: dayIndex,
    title: '西宁 → 青海湖',
    city: '青海湖',
    lat: 36.9,
    lon: 100.2,
    altitude: 3200,
    departure: { time: '07:30', reason: '车程 2.5 小时，赶在旅行团到达前进入二郎剑' },
    transport: {
      mode: '自驾',
      detail: '京藏高速转 109 国道，151 km；过路费 45 元；湟源服务区补电 30 分钟',
      km: 151,
      hours: 2.5,
      cost: 120,
      tolls: 45,
      estimate: true,
      charging: [{ place: '湟源服务区', minutes: 30, note: '国网快充，8 个桩' }],
    },
    stops: [
      { name: '二郎剑景区', ticket: 100, hours: 2, estimate: false, note: '8:30 前到可避开旅行团', booking: '现场购票' },
      { name: '环湖西路观景台', ticket: 0, hours: 0.5, estimate: false, note: '免费，适合看日落', booking: '无需预约' },
    ],
    food: [
      { name: '青海湖渔场餐厅', meal: '午饭', perPerson: 60, note: '湟鱼是保护动物，不要点' },
      { name: '客栈餐厅', meal: '晚饭', perPerson: 50, note: '湖景位要提前说' },
    ],
    stay: {
      city: '青海湖',
      name: '二郎剑附近湖景客栈',
      pricePerRoom: 380,
      rooms: 2,
      nights: 1,
      reason: '第二天往茶卡方向，住湖边少开 40 分钟',
      estimate: true,
      sameAsPrevious: false,
    },
    packing: ['防晒霜 SPF50', '墨镜', '冲锋衣'],
    tips: ['海拔 3200 米，第一晚别洗澡别喝酒', '湖边风大，帽子要能系带'],
    cost: { transport: 165, tickets: 200, food: 220, stay: 760, other: 0 },
  }
  return [
    '【旅行需求】',
    describeBrief(brief),
    '',
    '【已确认的路线骨架】',
    `方案：${plan.label ?? ''}（${plan.days ?? route.length} 天）`,
    `概要：${plan.summary ?? ''}`,
    '全部行程：',
    ...route.map((item) => `  D${item.day} ${item.from ?? ''} → ${item.to ?? ''}（${item.km ?? '?'} km / ${item.hours ?? '?'} h），住 ${item.overnight ?? '?'}`),
    '',
    `【本次只生成第 ${dayIndex} 天】`,
    `当天路段：${leg.from ?? '?'} → ${leg.to ?? '?'}，约 ${leg.km ?? '?'} km，纯驾驶 ${leg.hours ?? '?'} 小时，落脚 ${leg.overnight ?? '?'}。`,
    before ? `前一天：住 ${before.overnight ?? '?'}，${before.highlight ?? ''}` : '前一天：这是第一天，从出发地开始。',
    after ? `后一天：${after.from ?? '?'} → ${after.to ?? '?'}，住 ${after.overnight ?? '?'}` : '后一天：这是最后一天，要留出返程时间。',
    '',
    '如果这一天和前一天住同一家酒店：stay.sameAsPrevious 写 true，nights 写 0，不要重复计算房费；否则 sameAsPrevious 写 false。',
    'city 必须等于骨架里这一天 overnight 的值，不要自行改城市；如果你认为因为人群或强度应该改住别处，把建议写进 tips 第一条（「建议改住 XX，因为…」），city 和 stay.city 仍保持骨架原值。',
    'lat / lon 是当天落脚点的十进制经纬度（保留 1–2 位小数，正数），系统用它查天气，必须给。',
    'altitude 是当天落脚点的海拔（米，整数，例如康定 2560、新都桥 3460、四姑娘山镇 3200、成都 500）。',
    '如果用户是中老年且 altitude ≥ 2500，tips 必须给出高原反应预警：常见症状、当晚怎么做（不洗澡、不饮酒、慢动作）、什么情况必须下撤、最近的卫生院或医院，并把当天车程控制在 250 公里内。',
    'stops 按游玩顺序列 2–4 个，ticket 是每人门票价（免费写 0），hours 是建议游玩小时数。',
    'food 列当天 2–3 顿，perPerson 是人均价。',
    'packing 只写这一天额外要带的东西（不要写常规证件，那是总清单的事）。',
    '',
    '【时间线粒度硬规则】',
    '1) transport.detail 只描述「从住处/上一落脚点到当天第一个景点」这一程，不超过 60 字；不要在这一项里写全天计划，也不要写景点之间的往返。',
    '2) 景点之间的交通（地铁 / 打车 / 轮渡 / 摆渡车）写进对应 stop 的 note 里，不超过 40 字，并写清方式、里程、耗时、价格。',
    '3) stops 按游玩顺序列 2–4 个，hours 要与相邻行程排得开：单段耗时不超过 2.5 小时（长途转场除外），全天活动在 07:00–21:30 之间，最晚不得晚于 22:00（用户明确说过“不要太晚”时压到 21:00 前）。',
    '4) 不要把一整天的交通串成一段文字；每一段交通只对应它真正发生的那一个时间点。',
    '',
    '【输出 JSON（字段类型照此）】',
    JSON.stringify(example, null, 2),
  ].join('\n')
}

export function buildPackingPrompt(brief, plan) {
  const route = Array.isArray(plan?.route) ? plan.route : []
  const cities = route.map((item) => item.overnight).filter(Boolean)
  const scene = []
  if (brief.camping === 'camp') scene.push('要露营')
  if (brief.camping === 'car') scene.push('要住车上')
  if (brief.transport === 'self-drive') scene.push(brief.fuel === 'ev' ? '开电动车' : '开燃油车')
  const example = {
    groups: [
      {
        title: '证件与钱',
        items: [
          { name: '身份证', qty: `${brief.peopleTotal} 张`, note: '住宿、门票、租车都要', essential: true },
          { name: '驾照', qty: '1 本', note: '自驾必带，电子驾照也存一份', essential: true },
        ],
      },
      {
        title: '户外与应急',
        items: [
          { name: '便携氧气瓶', qty: '2 瓶', note: '海拔 3000 米以上备用', essential: false },
        ],
      },
    ],
  }
  return [
    '【旅行需求摘要】',
    describeBrief(brief),
    '',
    `行程：${plan?.label ?? ''}，途经/住宿：${[...new Set(cities)].join('、') || '未提供'}`,
    `场景：${scene.join('、') || '常规自驾'}`,
    '',
    '【任务】',
    '给出一份完整但不啰嗦的打包清单，按场景取舍：高原、雨季、冬季、海边、沙漠各自该加什么就加什么。',
    '每一组 3–8 件；总数控制在 30 件以内；qty 用简短中文数量。',
    '',
    '【输出 JSON（字段类型照此）】',
    JSON.stringify(example, null, 2),
  ].join('\n')
}
