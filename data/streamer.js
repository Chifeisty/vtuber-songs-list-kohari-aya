/* ============================================================
   这个仓库只服务一位主播。
   要为新主播做一份歌单：Fork 仓库 → 改这个文件 → 换 assets/ 里的立绘
   → 部署。不要在一个仓库里放多位主播：歌单数量、更新时间一旦不同，
   看的人会忍不住横向比较，主播本人也会被拉进比较里。
   ============================================================ */

window.STREAMER = {
  name: "小针彩",
  romaji: "Kohari Aya",
  accent: "#FE688D",
  accentDeep: "#E84F7A",
  accentSoftDay: "#FFE6ED",
  accentSoftNight: "#3A2334",
  tagline: "想点的歌，一秒就找到。",
  portrait: "assets/portrait.webp",

  /* 首屏姿势序列：滚动到第几张由「舞台自己的进度」算，跟歌单长度无关。
     assets/poses 里是抠好、按脚底对齐、统一 800×1600 的 WebP，
     新增一张只要往数组里加路径，切换节奏会自动重算。
     留空则回退到上面的 portrait（只有一张，不做切换）。 */
  poses: [
    "assets/poses/bunny-21.webp",
    "assets/poses/bunny-17.webp",
    "assets/poses/bunny-18.webp",
    "assets/poses/bunny-19.webp",
    "assets/poses/bunny-20.webp"
  ],

  /* 备选服装：每套一组姿势，在「炸虾是GOAT」页用造型下拉切换。
     themeOutfit 只决定第一次来、还没手动选过造型时的默认穿法；
     之后选择存在本地，换主题不会再把衣服换掉。
     没在这里列出的不会被加载，首屏只拉当前那一套。 */
  outfits: {
    bunny: ["assets/poses/bunny-21.webp", "assets/poses/bunny-17.webp", "assets/poses/bunny-18.webp", "assets/poses/bunny-19.webp", "assets/poses/bunny-20.webp"],
    techwear: ["assets/poses/techwear-05.webp", "assets/poses/techwear-06.webp", "assets/poses/techwear-07.webp", "assets/poses/techwear-08.webp", "assets/poses/techwear-09.webp"],
    cardigan: ["assets/poses/cardigan-11.webp", "assets/poses/cardigan-12.webp", "assets/poses/cardigan-13.webp", "assets/poses/cardigan-14.webp", "assets/poses/cardigan-15.webp"]
  },
  outfit: "bunny",

  /* 造型下拉里显示的名字。fork 换人没填就直接用 outfits 的 key。 */
  outfitLabels: {
    bunny: "兔耳外套",
    techwear: "机能服",
    cardigan: "地雷系外套"
  },

  /* 首次访问的默认搭配：糖果粉配兔耳外套，深夜与心之怪盗共用地雷系
     （靠皮肤滤镜分开：一个压暗偏冷、一个转暗红），莱茵配机能服。
     只是初始值，不再跟着主题切换；填了 outfits 里没有的 key 会退回 outfit。 */
  themeOutfit: {
    light: "bunny",
    night: "cardigan",
    rhine: "techwear",
    p5: "cardigan"
  },

  updatedAt: "2026-12-16",
  sample: false,

  /* 顺序按歌回里的呈现顺序排，不另做字母序。
     原唱不确定的先写「未标注」，歌手筛选里能一眼看出还有几条待补。
     cover 是本地化的网易云专辑封面（assets/covers/song-NN.webp），
     新增歌曲时照同样命名放一张图即可；缺了会退回主题色底，不影响复制。 */
  songs: [
    { title: "好想你", artist: "朱主爱", lang: "zh", cover: "assets/covers/song-01.webp" },
    { title: "17", artist: "椎名林檎", lang: "jp", cover: "assets/covers/song-02.webp" },
    { title: "宁夏", artist: "梁静茹", lang: "zh", cover: "assets/covers/song-03.webp" },
    { title: "安静", artist: "周杰伦", lang: "zh", cover: "assets/covers/song-04.webp" },
    { title: "雨下一整晚", artist: "周杰伦", lang: "zh", cover: "assets/covers/song-05.webp" },
    { title: "公园", artist: "方大同", lang: "zh", cover: "assets/covers/song-06.webp" },
    { title: "绝不认输", artist: "未标注", lang: "zh", cover: "assets/covers/song-07.webp" },
    { title: "叮咚鸡", artist: "未标注", lang: "zh", cover: "assets/covers/song-08.webp" },
    { title: "老公天下第一", artist: "未标注", lang: "zh", note: "吐司版", cover: "assets/covers/song-09.webp" },
    { title: "太聪明", artist: "陈绮贞", lang: "zh", cover: "assets/covers/song-10.webp" },
    { title: "我的未来式", artist: "未标注", lang: "zh", note: "跨年歌回", cover: "assets/covers/song-11.webp" },
    { title: "恋爱ing", artist: "五月天", lang: "zh", cover: "assets/covers/song-12.webp" },
    { title: "我知道", artist: "BY2", lang: "zh", cover: "assets/covers/song-13.webp" },
    { title: "断了的弦", artist: "周杰伦", lang: "zh", cover: "assets/covers/song-14.webp" },
    { title: "我怀念的", artist: "孙燕姿", lang: "zh", cover: "assets/covers/song-15.webp" },
    { title: "至少还有你", artist: "林忆莲", lang: "zh", cover: "assets/covers/song-16.webp" },
    { title: "地图", artist: "黄淑惠", lang: "zh", cover: "assets/covers/song-17.webp" },
    { title: "开始放手", artist: "黄淑惠", lang: "zh", cover: "assets/covers/song-18.webp" },
    { title: "旅行的意义", artist: "陈绮贞", lang: "zh", cover: "assets/covers/song-19.webp" },
    { title: "一辈子的孤单", artist: "刘若英", lang: "zh", cover: "assets/covers/song-20.webp" },
    { title: "握不住的他", artist: "林俊杰", lang: "zh", cover: "assets/covers/song-21.webp" },
    { title: "你要的爱", artist: "戴佩妮", lang: "zh", cover: "assets/covers/song-22.webp" },
    { title: "热气球", artist: "黄淑惠", lang: "zh", cover: "assets/covers/song-23.webp" },
    { title: "屑屑", artist: "ChiliChill", lang: "zh", cover: "assets/covers/song-24.webp" },
    { title: "Wui229", artist: "陈娴静", lang: "zh", cover: "assets/covers/song-25.webp" },
    { title: "黑色幽默", artist: "周杰伦", lang: "zh", cover: "assets/covers/song-26.webp" },
    { title: "慢灵魂", artist: "卢广仲", lang: "zh", cover: "assets/covers/song-27.webp" },
    { title: "只对你有感觉", artist: "飞轮海", lang: "zh", cover: "assets/covers/song-28.webp" },
    { title: "甘南", artist: "Bo Peep", lang: "zh", cover: "assets/covers/song-29.webp" },
    { title: "还是分开", artist: "张叶蕾", lang: "zh", cover: "assets/covers/song-30.webp" },
    { title: "暖暖", artist: "梁静茹", lang: "zh", cover: "assets/covers/song-31.webp" },
    { title: "Honey Honey", artist: "孙燕姿", lang: "zh", cover: "assets/covers/song-32.webp" },
    { title: "骑士", artist: "黄龄", lang: "zh", cover: "assets/covers/song-33.webp" },
    { title: "time machine", artist: "mj apanay/aren park", lang: "en", cover: "assets/covers/song-34.webp" },
    { title: "More~Fly Me to The Moon", artist: "未标注", lang: "en", cover: "assets/covers/song-35.webp" },
    { title: "时间煮雨", artist: "郁可唯", lang: "zh", cover: "assets/covers/song-36.webp" }
  ],

  /* ---------- 关于页：本站说明 ---------- */
  profile: {
    lede: "小针彩在歌回里唱过的、以及明确点过的歌，都收在这里。",
    paragraphs: [
      "按歌名和歌手整理，方便开播时快速报出歌名。",
      "标了 Cover 的是翻唱版，没标的按原唱记。同一首歌两种都唱过，会分别列一行。",
      "整理靠人工，难免有漏——发现缺歌、歌名写错，或者某首其实不是她唱的，告诉整理者就好。"
    ]
  },

  /* 本站约定：三块固定说明，改文案直接改这里 */
  notes: [
    {
      title: "非官方",
      text: "粉丝自发维护，与主播本人及所属机构无关。站上不使用主播名义接任何东西。"
    },
    {
      title: "只做歌单",
      text: "不转载直播录像，不提供音源。这里只有歌名、歌手和版本。"
    },
    {
      title: "手动更新",
      text: "曲目由人一手一手补进来，更新日期显示在歌单页顶部，比日期新的歌可能还没录进来。"
    }
  ]
};
