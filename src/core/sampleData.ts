import type { ItemType, WordItem } from './types';
import { norm } from './utils';

export const SAMPLE_DECK = 'Ngôi nhà';
export const SAMPLE_DECK2 = 'Mẫu: ngữ pháp & cụm từ';

export const SAMPLE_WORDS: Partial<WordItem>[] = [
  {
    word: 'hall', pos: 'noun (n)', ipa: '/hɔːl/', ipa_us: '/hɔːl/', cefr: 'A2', emoji: '🚪',
    syll: 'HALL', freq: 'rất phổ biến', register: 'trung tính', v: 2,
    def_en: 'A hall is the area just inside the front door of a house, or a large room or building used for meetings and events.',
    core: 'Hình ảnh gốc: một không gian rộng, trống để người ta đi qua hoặc tụ họp → sảnh nhà, hành lang, hội trường, toà thị chính.',
    senses: [
      { vi: 'sảnh, lối vào trong nhà', def_en: 'the area inside the front door', example: 'Hang your coat in the hall.', example_vi: 'Treo áo khoác ở sảnh nhé.' },
      { vi: 'hành lang', def_en: 'a passage between rooms', example: 'Her office is at the end of the hall.', example_vi: 'Văn phòng cô ấy ở cuối hành lang.' },
      { vi: 'hội trường, phòng lớn', def_en: 'a large room or building for events', example: 'The concert was held in the main hall.', example_vi: 'Buổi hoà nhạc được tổ chức ở hội trường chính.' },
    ],
    mistakes: [
      { wrong: 'on the hall', right: 'in the hall', why: 'Sảnh là không gian bao quanh nên dùng "in".' },
      { wrong: 'hole /həʊl/', right: 'hall /hɔːl/', why: 'Người Việt hay đọc nhầm với "hole" (cái lỗ); "hall" có âm /ɔː/ dài.' },
    ],
    related: ['front door', 'stairs', 'corridor', 'coat hook', 'doorbell'],
    vi: 'sảnh, lối vào trong nhà; hành lang; hội trường',
    suggest: ['Space just inside the front door where coats are hung', 'Long passage that connects the rooms', 'Large room for concerts or meetings'],
    example: 'Please leave your muddy boots in the hall.', example_vi: 'Vui lòng để đôi ủng dính bùn ở sảnh.',
    synonyms: ['hallway', 'corridor', 'entrance', 'lobby'],
    synonym_sentences: [
      'The hallway was lined with family photos.',
      'Her office is at the end of the corridor.',
      'Wait for me at the main entrance.',
      'We met in the hotel lobby.',
    ],
    collocations: [
      'entrance hall (sảnh vào)', 'main hall (hội trường chính)', 'town hall (toà thị chính)',
      'concert hall (phòng hoà nhạc)', 'sports hall (nhà thi đấu)', 'dining hall (nhà ăn tập thể)',
      'walk down the hall (đi dọc hành lang)', 'a narrow hall (hành lang hẹp)',
      'hall of residence (ký túc xá – Anh)', 'across the hall (ở phía bên kia hành lang)',
    ] as any,
    family: [{ w: 'hallway', pos: 'n', vi: 'hành lang, lối đi trong nhà' }],
    grammar: [
      { pattern: 'in / into the hall', vi: 'ở trong / đi vào sảnh (dùng "in", không dùng "on")', example: 'The kids ran into the hall.' },
      { pattern: 'across / down the hall (from sb)', vi: 'ở bên kia / cuối hành lang so với ai', example: 'My room is just across the hall from yours.' },
    ],
    mnemonic: '"hall" nghe như "hô": đứng giữa hội trường hô một tiếng là vang khắp sảnh.',
  },
  {
    word: 'balcony', pos: 'noun (n)', ipa: '/ˈbælkəni/', ipa_us: '/ˈbælkəni/', cefr: 'A2', emoji: '🌇',
    vi: 'ban công; tầng trên (khán phòng nhà hát)',
    suggest: ['Small platform outside an upstairs window', 'Place to water plants and watch the street from above', 'Upper seating level in a theatre'],
    example: 'We had breakfast on the balcony overlooking the sea.', example_vi: 'Chúng tôi ăn sáng trên ban công nhìn ra biển.',
    synonyms: ['terrace', 'veranda', 'gallery'],
    synonym_sentences: [
      'Our flat has a sunny terrace on the roof.',
      'They sat on the veranda drinking tea.',
      'We bought cheap seats in the gallery.',
      'The terrace was full of flower pots.',
    ],
    collocations: [
      'on the balcony (trên ban công)', 'private balcony (ban công riêng)', 'sea-view balcony (ban công hướng biển)',
      'sunny balcony (ban công đầy nắng)', 'narrow balcony (ban công hẹp)', 'step out onto the balcony (bước ra ban công)',
      'balcony door (cửa ban công)', 'balcony railing (lan can ban công)', 'a room with a balcony (phòng có ban công)',
      'balcony seats (ghế tầng trên – nhà hát)',
    ] as any,
    family: [{ w: 'balconied', pos: 'adj', vi: 'có ban công' }],
    grammar: [
      { pattern: 'on the balcony', vi: 'dùng giới từ "on" (không dùng "in")', example: 'She was smoking on the balcony.' },
      { pattern: 'a room / flat with a balcony', vi: 'phòng / căn hộ có ban công', example: 'I booked a room with a balcony.' },
    ],
    mnemonic: '"bal-co-ny" ≈ "ban công ni": ra cái ban công ni mà hóng gió.',
  },
  {
    word: 'attic', pos: 'noun (n)', ipa: '/ˈætɪk/', ipa_us: '/ˈætɪk/', cefr: 'B1', emoji: '🏚️',
    vi: 'gác mái, tầng áp mái',
    suggest: ['Room right under the roof of a house', 'Dusty place where old boxes are stored', 'Space reached by a ladder at the very top'],
    example: "We found Grandma's old letters in the attic.", example_vi: 'Chúng tôi tìm thấy những lá thư cũ của bà trên gác mái.',
    synonyms: ['loft', 'garret', 'roof space'],
    synonym_sentences: [
      'They turned the loft into a bedroom.',
      'The poor artist lived in a tiny garret.',
      'Insulate the roof space to save energy.',
      'Kids love hiding in the loft.',
    ],
    collocations: [
      'in the attic (trên gác mái)', 'attic room (phòng gác mái)', 'attic window (cửa sổ mái)',
      'attic conversion (cải tạo gác mái thành phòng)', 'dusty attic (gác mái bụi bặm)',
      'climb up to the attic (trèo lên gác mái)', 'store things in the attic (cất đồ trên gác mái)',
      'clear out the attic (dọn gác mái)', 'cramped attic (gác mái chật chội)', 'attic stairs (cầu thang lên gác mái)',
    ] as any,
    family: [],
    grammar: [
      { pattern: 'in / up in the attic', vi: 'ở trên gác mái', example: 'The old toys are up in the attic.' },
      { pattern: 'convert the attic into + N', vi: 'cải tạo gác mái thành …', example: 'They converted the attic into a study.' },
    ],
    mnemonic: '"attic" ≈ "a, tít": gác mái nằm tít trên cùng của ngôi nhà.',
  },
  {
    word: 'pantry', pos: 'noun (n)', ipa: '/ˈpæntri/', ipa_us: '/ˈpæntri/', cefr: 'B1', emoji: '🥫',
    vi: 'phòng / tủ đựng thức ăn khô',
    suggest: ['Small room next to the kitchen for dry food', 'Shelves of rice, pasta and canned goods', 'Where flour and spices are kept'],
    example: 'Check the pantry to see if we have any pasta left.', example_vi: 'Kiểm tra tủ đồ ăn xem còn mì ống không.',
    synonyms: ['larder', 'storeroom', 'cupboard'],
    synonym_sentences: [
      'The larder was full of jams and pickles.',
      'Extra chairs are kept in the storeroom.',
      'Put the cereal back in the cupboard.',
      "Grandma's larder always smelled of spices.",
    ],
    collocations: [
      'kitchen pantry (tủ thức ăn trong bếp)', 'well-stocked pantry (tủ đồ ăn đầy ắp)', 'walk-in pantry (phòng kho thức ăn)',
      'pantry shelf (kệ đựng đồ ăn)', 'pantry staples (thực phẩm thiết yếu dự trữ)', 'stock the pantry (chất đầy tủ thức ăn)',
      'raid the pantry (lục tủ đồ ăn)', 'organize the pantry (sắp xếp kho thức ăn)', 'empty pantry (tủ đồ ăn trống trơn)',
      'food pantry (điểm phát thực phẩm từ thiện – Mỹ)',
    ] as any,
    family: [],
    grammar: [
      { pattern: 'in the pantry', vi: 'trong tủ / phòng đựng thức ăn', example: 'The rice is in the pantry.' },
      { pattern: 'pantry + N (danh từ ghép)', vi: 'pantry đứng trước bổ nghĩa cho danh từ khác', example: 'Make a list of pantry items before shopping.' },
    ],
    mnemonic: '"pantry" = "pan" (cái chảo) + "try": lấy đồ trong pantry ra cho vào chảo nấu thử.',
  },
  {
    word: 'porch', pos: 'noun (n)', ipa: '/pɔːtʃ/', ipa_us: '/pɔːrtʃ/', cefr: 'B1', emoji: '🏡',
    vi: 'hiên trước cửa, mái hiên lối vào',
    suggest: ['Covered area in front of the main door', 'Place to sit in a rocking chair outside the house', 'Where parcels are left by the delivery driver'],
    example: 'The delivery man left the parcel on the porch.', example_vi: 'Người giao hàng để gói hàng ở hiên nhà.',
    synonyms: ['veranda', 'entrance', 'stoop'],
    synonym_sentences: [
      'We watched the rain from the veranda.',
      'Meet me at the side entrance.',
      'Kids were sitting on the stoop eating ice cream.',
      'The veranda wraps around the whole house.',
    ],
    collocations: [
      'front porch (hiên trước)', 'back porch (hiên sau)', 'on the porch (ở hiên nhà)', 'porch light (đèn hiên)',
      'porch swing (xích đu ngoài hiên)', 'covered porch (hiên có mái che)', 'sit on the porch (ngồi ngoài hiên)',
      'porch steps (bậc thềm hiên)', 'screened porch (hiên có lưới chắn côn trùng)', 'sweep the porch (quét hiên)',
    ] as any,
    family: [],
    grammar: [
      { pattern: 'on the porch', vi: 'ở ngoài hiên (dùng "on")', example: 'Grandpa is reading on the porch.' },
      { pattern: 'leave sth on the porch', vi: 'để vật gì ở hiên', example: 'Just leave the box on the porch, please.' },
    ],
    mnemonic: '"porch" ≈ "pó": cởi giày "pó" ở hiên rồi mới vào nhà.',
  },
  {
    word: 'cloakroom', pos: 'noun (n)', ipa: '/ˈkləʊkruːm/', ipa_us: '/ˈkloʊkruːm/', cefr: 'B2', emoji: '🧥',
    vi: 'phòng gửi áo khoác, đồ đạc; (Anh) nhà vệ sinh ở tầng trệt',
    suggest: ['Room where visitors leave coats and bags', 'Hand over a jacket and get a numbered ticket', 'Found near the entrance of a theatre or restaurant'],
    example: 'You can leave your coat in the cloakroom.', example_vi: 'Bạn có thể gửi áo khoác ở phòng gửi đồ.',
    synonyms: ['coatroom', 'checkroom', 'lavatory'],
    synonym_sentences: [
      'Leave your umbrella in the coatroom.',
      'The checkroom closes at midnight.',
      'The lavatory is on the ground floor.',
      'There was a long queue at the coatroom.',
    ],
    collocations: [
      'cloakroom ticket (vé gửi đồ)', 'cloakroom attendant (nhân viên giữ đồ)',
      'leave sth in the cloakroom (gửi đồ ở phòng giữ đồ)', 'collect your coat from the cloakroom (nhận lại áo)',
      'hotel cloakroom (phòng gửi đồ khách sạn)', 'theatre cloakroom (phòng gửi đồ nhà hát)', 'cloakroom fee (phí gửi đồ)',
      'free cloakroom (gửi đồ miễn phí)', 'downstairs cloakroom (nhà vệ sinh tầng dưới – Anh)', 'staff cloakroom (phòng thay đồ nhân viên)',
    ] as any,
    family: [
      { w: 'cloak', pos: 'n', vi: 'áo choàng' },
      { w: 'cloak', pos: 'v', vi: 'che giấu, bao phủ' },
      { w: 'cloaked', pos: 'adj', vi: 'được che phủ, che giấu' },
    ],
    grammar: [
      { pattern: 'in the cloakroom', vi: 'trong phòng gửi đồ', example: 'My bag is in the cloakroom.' },
      { pattern: 'check sth (in) at the cloakroom', vi: 'gửi đồ tại quầy giữ đồ', example: 'We checked our coats at the cloakroom.' },
    ],
    mnemonic: 'cloak (áo choàng) + room (phòng) = phòng để áo choàng.',
  },
  {
    word: 'conservatory', pos: 'noun (n)', ipa: '/kənˈsɜːvətri/', ipa_us: '/kənˈsɜːrvətɔːri/', cefr: 'B2', emoji: '🪴',
    syll: 'con·SER·va·to·ry', freq: 'ít gặp', register: 'trung tính', v: 2,
    def_en: 'A conservatory is a glass room built onto a house, used for plants or for sitting in; it can also be a school of music.',
    core: 'Gốc "conserve" = giữ gìn: nơi giữ ấm và bảo vệ cây cối → và nơi giữ gìn, đào tạo âm nhạc.',
    senses: [
      { vi: 'phòng kính gắn với nhà', def_en: 'a glass room attached to a house', example: 'We grow tomatoes in the conservatory.', example_vi: 'Chúng tôi trồng cà chua trong phòng kính.' },
      { vi: 'nhạc viện', def_en: 'a school for music', example: 'She won a place at the national conservatory.', example_vi: 'Cô ấy đậu vào nhạc viện quốc gia.' },
    ],
    mistakes: [{ wrong: 'con-SER-va-TO-ry (nhấn 2 chỗ)', right: 'con-SER-va-to-ry', why: 'Chỉ nhấn âm thứ hai; người Việt hay nhấn đều các âm.' }],
    vi: 'phòng kính gắn liền với nhà (trồng cây, ngồi nghỉ); nhạc viện',
    suggest: ['Glass room attached to a house, full of plants', 'Sunny place to sit surrounded by green leaves', 'School where musicians are trained'],
    example: 'We have tea in the conservatory on winter afternoons.', example_vi: 'Chúng tôi uống trà trong phòng kính vào những buổi chiều đông.',
    synonyms: ['sunroom', 'greenhouse', 'glasshouse', 'conservatoire'],
    synonym_sentences: [
      'The sunroom is the warmest room in the house.',
      'Tomatoes grow fast in the greenhouse.',
      'The botanical garden has a huge glasshouse.',
      'She studied piano at a Paris conservatoire.',
    ],
    collocations: [
      'build a conservatory (xây phòng kính)', 'Victorian conservatory (phòng kính kiểu Victoria)',
      'heated conservatory (phòng kính có sưởi)', 'conservatory roof (mái phòng kính)',
      'conservatory furniture (nội thất phòng kính)', 'sit in the conservatory (ngồi trong phòng kính)',
      'music conservatory (nhạc viện)', 'study at the conservatory (học ở nhạc viện)',
      'bright conservatory (phòng kính sáng sủa)', 'lean-to conservatory (phòng kính dựa tường)',
    ] as any,
    family: [
      { w: 'conserve', pos: 'v', vi: 'bảo tồn, giữ gìn', example: 'We must conserve water during the dry season.' },
      { w: 'conservation', pos: 'n', vi: 'sự bảo tồn', example: 'The park was created for wildlife conservation.' },
      { w: 'conservative', pos: 'adj', vi: 'bảo thủ, thận trọng' },
      { w: 'conservationist', pos: 'n', vi: 'nhà bảo tồn' },
    ],
    grammar: [
      { pattern: 'in the conservatory', vi: 'trong phòng kính', example: 'The orchids grow well in the conservatory.' },
      { pattern: 'at the conservatory', vi: 'học tại nhạc viện', example: 'He trained as a violinist at the conservatory.' },
    ],
    mnemonic: 'conserve = giữ gìn → conservatory: phòng kính giữ ấm cho cây (và nơi giữ gìn âm nhạc: nhạc viện).',
  },
  {
    word: 'den', pos: 'noun (n)', ipa: '/den/', ipa_us: '/den/', cefr: 'B2', emoji: '🦊',
    syll: 'DEN', freq: 'phổ biến', register: 'trung tính; "phòng riêng" hơi thân mật (Mỹ)', v: 2,
    def_en: 'A den is the home of some wild animals, or a quiet, comfortable room where a person relaxes or works.',
    core: 'Hình ảnh gốc: cái hang kín đáo nơi con thú trốn và nghỉ ngơi → phòng riêng ấm cúng của người, hay ổ bí mật của kẻ xấu.',
    senses: [
      { vi: 'hang thú', def_en: "a wild animal's hidden home", example: 'The fox ran back to its den.', example_vi: 'Con cáo chạy về hang.' },
      { vi: 'phòng riêng ấm cúng', def_en: 'a cosy private room in a home', example: 'Dad is watching football in the den.', example_vi: 'Bố đang xem bóng đá trong phòng riêng.' },
      { vi: 'ổ (tội phạm, tệ nạn)', def_en: 'a secret place for illegal activity', example: 'Police raided a gambling den last night.', example_vi: 'Cảnh sát đột kích một sòng bạc lậu tối qua.' },
    ],
    mistakes: [{ wrong: 'a den of thief', right: 'a den of thieves', why: 'Sau "den of" dùng danh từ số nhiều.' }],
    related: ['fox', 'lion', 'sofa', 'hideout', 'criminal'],
    vi: 'hang thú; phòng riêng ấm cúng để thư giãn; ổ (tội phạm)',
    suggest: ['Home of a fox or a lion', 'Cosy room for reading or watching TV', 'Secret hideout where criminals meet'],
    example: 'Dad spends his evenings reading in his den.', example_vi: 'Bố dành buổi tối đọc sách trong phòng riêng của mình.',
    synonyms: ['lair', 'study', 'hideaway', 'burrow'],
    synonym_sentences: [
      'The dragon guarded its lair.',
      'She works from a small study upstairs.',
      'The cabin was their weekend hideaway.',
      'Rabbits dug a burrow under the fence.',
    ],
    collocations: [
      "lion's den (hang sư tử)", 'fox den (hang cáo)', 'den of thieves (ổ trộm cướp)',
      'den of iniquity (chốn ăn chơi trác táng)', 'cosy den (phòng riêng ấm cúng)',
      'family den (phòng sinh hoạt gia đình – Mỹ)', 'retreat to the den (lui về phòng riêng)',
      'gambling den (sòng bạc lậu)', 'opium den (tiệm hút thuốc phiện)', "walk into the lion's den (lao vào hang cọp)",
    ] as any,
    family: [],
    grammar: [
      { pattern: 'in the den', vi: 'trong phòng riêng / trong hang', example: 'The cubs stayed in the den all day.' },
      { pattern: "walk into the lion's den (idiom)", vi: 'tự đặt mình vào tình huống nguy hiểm', example: "Meeting their lawyers alone is walking into the lion's den." },
    ],
    mnemonic: '"den" ≈ "đèn": phòng riêng ấm cúng, bật đèn ngồi đọc sách; con cáo thì mang đèn vào hang.',
  },
  {
    word: 'cellar', pos: 'noun (n)', ipa: '/ˈselə(r)/', ipa_us: '/ˈselər/', cefr: 'B1', emoji: '🍷',
    vi: 'hầm (dưới nhà) để chứa đồ; hầm rượu',
    suggest: ['Underground room below a house', 'Cool dark place for storing wine bottles', 'Reached by steps going down from the kitchen'],
    example: 'He keeps his best wine in the cellar.', example_vi: 'Ông ấy cất rượu ngon nhất trong hầm.',
    synonyms: ['basement', 'vault', 'crypt'],
    synonym_sentences: [
      'The basement flooded after the storm.',
      'The gold was kept in the bank vault.',
      'The old church has a crypt beneath it.',
      'We turned the basement into a gym.',
    ],
    collocations: [
      'wine cellar (hầm rượu)', 'coal cellar (hầm than)', 'root cellar (hầm trữ rau củ)', 'damp cellar (hầm ẩm thấp)',
      'go down to the cellar (đi xuống hầm)', 'cellar door (cửa hầm)', 'cellar steps (bậc xuống hầm)',
      'store sth in the cellar (cất trữ trong hầm)', 'cellar bar (quán bar dưới hầm)', 'well-stocked cellar (hầm rượu đầy ắp)',
    ] as any,
    family: [],
    grammar: [
      { pattern: 'in / down in the cellar', vi: 'ở dưới hầm', example: 'The jars are down in the cellar.' },
      { pattern: 'cellar vs basement', vi: 'cellar thường để chứa đồ / rượu; basement là tầng hầm có thể ở hoặc làm việc', example: 'Our basement has a bedroom, but the cellar is only for storage.' },
    ],
    mnemonic: '"cellar" ≈ "xe-lơ": chiếc xe lơ lăn xuống hầm tối dưới nhà.',
  },
  {
    word: 'patio', pos: 'noun (n)', ipa: '/ˈpætiəʊ/', ipa_us: '/ˈpætioʊ/', cefr: 'B1', emoji: '🪑',
    vi: 'sân lát gạch / đá cạnh nhà (thường ở sau nhà) để ngồi ngoài trời',
    suggest: ['Paved area behind a house for outdoor meals', 'Place for a barbecue and garden chairs', 'Open-air space with tiles or stones next to the garden'],
    example: 'We had a barbecue on the patio last weekend.', example_vi: 'Cuối tuần trước chúng tôi nướng BBQ ở sân sau.',
    synonyms: ['terrace', 'courtyard', 'deck'],
    synonym_sentences: [
      'The café has tables on the terrace.',
      'Children played in the courtyard.',
      'We built a wooden deck in the garden.',
      'Dinner was served on the terrace.',
    ],
    collocations: [
      'on the patio (ở sân hiên)', 'patio doors (cửa kính trượt ra sân)', 'patio furniture (bàn ghế sân vườn)',
      'patio heater (đèn sưởi ngoài trời)', 'back patio (sân sau)', 'paved patio (sân lát gạch)',
      'patio umbrella (dù che sân)', 'sit out on the patio (ra ngồi ngoài sân)', 'lay a patio (lát sân)',
      'patio garden (vườn sân lát)',
    ] as any,
    family: [],
    grammar: [
      { pattern: 'on the patio', vi: 'ở sân hiên (dùng "on")', example: "Let's eat on the patio tonight." },
      { pattern: 'patio + N', vi: 'danh từ ghép: patio doors, patio table…', example: 'Open the patio doors to let some air in.' },
    ],
    mnemonic: '"patio" ≈ "pa-ti" (party): tổ chức party nướng ngoài sân sau.',
  },
];

export const SAMPLE_EXTRA: Partial<WordItem>[] = [
  {
    type: 'grammar', v: 2, word: 'Present perfect vs past simple', pos: 'ngữ pháp', cefr: 'B1', emoji: '⏳',
    vi: 'Hiện tại hoàn thành và quá khứ đơn: khi nào dùng thì nào',
    core: 'Hình dung: quá khứ đơn là một bức ảnh đã đóng khung, có ngày giờ rõ ràng. Hiện tại hoàn thành là sợi dây nối từ quá khứ tới hiện tại: chưa nói khi nào, nhưng kết quả hoặc trải nghiệm vẫn còn “dính” tới bây giờ.',
    form: [
      { label: 'Hiện tại hoàn thành', formula: 'S + have/has + V3/ed' },
      { label: 'Quá khứ đơn', formula: 'S + V2/ed' },
      { label: 'Phủ định', formula: "S + haven't/hasn't + V3  |  S + didn't + V" },
      { label: 'Nghi vấn', formula: 'Have/Has + S + V3?  |  Did + S + V?' },
    ],
    uses: [
      { when: 'Trải nghiệm trong đời, không nói thời điểm → hiện tại hoàn thành', example: 'I have visited Japan twice.', example_vi: 'Tôi đã đến Nhật hai lần.' },
      { when: 'Có thời điểm xác định trong quá khứ (yesterday, in 2019, last week, ago) → quá khứ đơn', example: 'I visited Japan in 2019.', example_vi: 'Tôi đến Nhật năm 2019.' },
      { when: 'Hành động bắt đầu trong quá khứ, vẫn còn tiếp diễn (for, since) → hiện tại hoàn thành', example: 'She has worked here since 2020.', example_vi: 'Cô ấy làm ở đây từ năm 2020.' },
      { when: 'Kết quả còn thấy ở hiện tại → hiện tại hoàn thành', example: "I've lost my keys, so I can't get in.", example_vi: 'Tôi làm mất chìa khoá nên không vào được.' },
    ],
    signals: ['ever', 'never', 'already', 'yet', 'just', 'so far', 'for', 'since', 'yesterday', 'last …', '… ago', 'in 2019'],
    contrast: [{ vs: 'Quá khứ đơn', diff: 'Có mốc thời gian đã kết thúc thì bắt buộc dùng quá khứ đơn, dù tiếng Việt đều nói “đã”.', a: 'I have finished my report. (vừa xong, giờ nộp được)', b: 'I finished my report yesterday.' }],
    mistakes: [
      { wrong: 'I have seen him yesterday.', right: 'I saw him yesterday.', why: 'Có “yesterday” là mốc đã qua, nên dùng quá khứ đơn. Tiếng Việt “đã” không phân biệt hai thì này.' },
      { wrong: 'I live here since 2020.', right: 'I have lived here since 2020.', why: 'Kéo dài từ quá khứ tới nay với "since" cần hiện tại hoàn thành.' },
    ],
    example: 'Have you ever eaten durian? – Yes, I ate it last summer.', example_vi: 'Bạn từng ăn sầu riêng chưa? – Rồi, tôi ăn hồi hè năm ngoái.',
    exercises: [
      { kind: 'mcq', q: "I ___ my keys. I can't open the door.", options: ['have lost', 'lost', 'was losing', 'lose'], answer: 'have lost', accept: [], explain: 'Kết quả còn ở hiện tại (không vào được) → hiện tại hoàn thành.' },
      { kind: 'mcq', q: 'She ___ to Paris in 2018.', options: ['went', 'has gone', 'has been', 'goes'], answer: 'went', accept: [], explain: '“in 2018” là mốc quá khứ → quá khứ đơn.' },
      { kind: 'cloze', q: 'We ___ (know) each other for ten years.', options: [], answer: 'have known', accept: ["'ve known"], explain: '“for ten years” kéo dài tới nay → have known.' },
      { kind: 'cloze', q: 'They ___ (move) to Da Nang two months ago.', options: [], answer: 'moved', accept: [], explain: '“ago” → quá khứ đơn.' },
      { kind: 'fix', q: 'I have met my best friend in 2015.', options: [], answer: 'I met my best friend in 2015.', accept: [], explain: 'Có “in 2015” → quá khứ đơn.' },
      { kind: 'fix', q: 'He works for this company since 2021.', options: [], answer: 'He has worked for this company since 2021.', accept: ["He's worked for this company since 2021."], explain: '“since” → hiện tại hoàn thành.' },
      { kind: 'transform', q: 'Viết lại câu dùng "for": I started learning English three years ago.', options: [], answer: 'I have learned English for three years.', accept: ['I have been learning English for three years.', 'I have learnt English for three years.'], explain: 'Bắt đầu cách đây 3 năm và vẫn đang học → have learned/have been learning … for three years.' },
      { kind: 'mcq', q: '___ you ever ___ sushi?', options: ['Have / tried', 'Did / try', 'Do / try', 'Have / try'], answer: 'Have / tried', accept: [], explain: '“ever” hỏi trải nghiệm → Have you ever tried.' },
    ],
    memory: { sound: '', story: 'Quá khứ đơn như tấm ảnh treo tường có ghi ngày; hiện tại hoàn thành như vết sơn còn ướt trên tay bạn.', roots: '', confuse: 'Tiếng Việt chỉ có “đã”; hãy tìm mốc thời gian: có mốc đã qua → V2, không mốc hoặc kéo tới nay → have + V3.' },
  },
  {
    type: 'phrase', v: 2, word: 'on the other hand', pos: 'từ nối', cefr: 'B1', emoji: '🤲', register: 'trung tính, dùng cả nói và viết',
    vi: 'mặt khác, ngược lại', def_en: 'Used to introduce a different or opposite point of view from the one just mentioned.',
    func: 'Đưa ra ý trái chiều với ý vừa nói, rất hay dùng trong bài luận IELTS và khi cân nhắc ưu nhược điểm.',
    structure: 'On the one hand, … . On the other hand, …',
    example: 'Living in the city is exciting. On the other hand, it is very expensive.', example_vi: 'Sống ở thành phố thì thú vị. Mặt khác, nó rất đắt đỏ.',
    examples: [
      { en: 'On the one hand, the job pays well; on the other hand, the hours are long.', vi: 'Một mặt công việc lương cao; mặt khác giờ làm lại dài.' },
      { en: 'Online classes are flexible. On the other hand, students may feel isolated.', vi: 'Học trực tuyến linh hoạt. Mặt khác, học sinh có thể thấy cô lập.' },
    ],
    synonyms: ['however', 'by contrast', 'conversely'],
    variations: ['On the one hand … on the other hand'],
    mistakes: [
      { wrong: 'In the other hand', right: 'On the other hand', why: 'Cụm cố định dùng giới từ "on".' },
      { wrong: 'On the other hand, I also like coffee.', right: 'In addition, I also like coffee.', why: 'Chỉ dùng khi ý sau TRÁI với ý trước, không dùng để thêm ý cùng chiều.' },
    ],
    memory: { sound: '', story: 'Giơ hai bàn tay: tay này cầm ưu điểm, tay kia (the other hand) cầm nhược điểm.', roots: '', confuse: 'Khác "in addition" (thêm ý cùng chiều) và "on the contrary" (phản bác thẳng ý vừa nói).' },
  },
];

export const TIPS: [string, string][] = [
  ['Nhớ trước, lật sau', 'Cố nhớ nghĩa hoặc gõ ra từ trước khi xem đáp án. Chính lúc gắng nhớ (active recall) là lúc não ghi sâu nhất.'],
  ['Ôn đúng lúc sắp quên', 'App dùng thuật toán FSRS, cùng loại với Anki bản mới, để hẹn ngày ôn khi khả năng nhớ của bạn còn khoảng 90%.'],
  ['Học cả cụm, đừng học từ trơ trọi', 'Đọc câu ví dụ và collocations. Nhớ "make a reservation" giúp bạn nói được, còn nhớ mỗi "reservation" thì chỉ để hiểu.'],
  ['Tự viết câu của mình', 'Câu tự đặt nhớ lâu hơn câu đọc sẵn. Chơi "Đặt câu" để AI chấm và sửa cho bạn.'],
  ['Chữ + hình + âm thanh', 'Mỗi từ có emoji/ảnh, phát âm và câu ví dụ: càng nhiều đường dẫn, càng dễ nhớ lại.'],
  ['Ít mà đều', '10 từ mới mỗi ngày là khoảng 3.650 từ một năm. Giữ chuỗi ngày quan trọng hơn học dồn.'],
  ['Trộn nhiều kiểu bài', 'Nghe, gõ, chọn đáp án xen kẽ nhau (interleaving) giúp bạn nhận ra từ trong mọi tình huống.'],
  ['Thẻ "hay quên" cần được sửa', 'Từ bị quên từ 6 lần trở lên được gắn nhãn Hay quên. Hãy thêm mẹo nhớ hoặc ảnh riêng cho chúng.'],
];

export const ITEM_TYPES: Record<ItemType, string> = {
  word: 'Từ vựng',
  phrase: 'Cụm từ & mẫu câu',
  grammar: 'Ngữ pháp',
  gcard: 'Thẻ ngữ pháp nhỏ',
};
export const ADD_TYPES: ItemType[] = ['word', 'phrase', 'grammar'];
export const isLexical = (w: Partial<WordItem>): boolean => ['word', 'phrase'].includes(w.type || 'word');
export const typeOf = (w: Partial<WordItem>): ItemType => (w.type || 'word') as ItemType;

export const STATE_LABEL: Record<string, string> = {
  new: 'Mới',
  learn: 'Đang học',
  young: 'Đang nhớ',
  mature: 'Đã thuộc',
  leech: 'Hay quên',
};

export const TYPE_HELP: Record<'word' | 'phrase' | 'grammar', { label: string; ph: string }> = {
  word: {
    label: 'Mỗi dòng một từ (hoặc cách nhau bằng dấu phẩy). Muốn AI chọn đúng nghĩa thì thêm câu ngữ cảnh sau dấu |',
    ph: 'hall, balcony, attic, pantry\nhoặc\ntake off | The plane will take off at 9 a.m.\nbank | We sat on the bank of the river.',
  },
  phrase: {
    label: 'Mỗi dòng một cụm từ, thành ngữ, mẫu câu hay câu giao tiếp. Có thể thêm ngữ cảnh sau dấu |',
    ph: 'on the other hand\nlook forward to + V-ing\nIt is widely believed that…\nWould you mind + V-ing?\nbreak the ice',
  },
  grammar: {
    label: 'Mỗi dòng một điểm ngữ pháp hoặc cấu trúc câu, viết bằng tiếng Anh hay tiếng Việt đều được',
    ph: 'Present perfect vs past simple\nCâu điều kiện loại 2\nPassive voice with modal verbs\nused to / be used to / get used to\nĐảo ngữ với Not only… but also',
  },
};

export const THEMES: [string, string, string, number][] = [
  ['leaf', 'Lá non', '#58cc02', 0],
  ['ocean', 'Đại dương', '#38bdf8', 120],
  ['sunset', 'Hoàng hôn', '#ff8a3d', 120],
  ['grape', 'Nho tím', '#b07cff', 120],
  ['sakura', 'Hoa anh đào', '#ff6fae', 120],
];

export const IOS_ACCENTS: [string, string][] = [
  ['#007aff', 'Xanh iOS'],
  ['#34c759', 'Xanh lá'],
  ['#5856d6', 'Tím indigo'],
  ['#af52de', 'Tím violet'],
  ['#ff2d55', 'Hồng'],
  ['#ff9500', 'Cam'],
  ['#ffcc00', 'Vàng'],
  ['#5ac8fa', 'Xanh trời'],
];

export const INTRO_TIP: Record<ItemType, string> = {
  word: 'Lần gặp đầu: tập trung vào mặt chữ, âm thanh và nghĩa chính. Nghe, đọc to, gõ lại một lần. Việc đặt câu sẽ đến sau, khi bạn đã nhớ được từ, vì viết câu quá sớm khiến não bỏ qua mặt chữ.',
  phrase: 'Lần gặp đầu: nghe và gõ lại cả cụm như một khối. Đọc kỹ “dùng khi nào” để gắn cụm với tình huống thật.',
  gcard: 'Hiểu trước, nhớ sau: đọc kỹ đáp án và lời giải thích, xem sơ đồ chủ điểm nếu cần. Mỗi thẻ chỉ một ý nhỏ, nên lát nữa bạn sẽ được hỏi lại đúng ý này.',
  grammar: 'Đọc công thức, hình dung cốt lõi và phần phân biệt. Ngay sau đây bạn sẽ làm bài luyện, vì học quy tắc rõ ràng rồi luyện ngay là cách học ngữ pháp hiệu quả nhất.',
};

export const MODE_LABEL: Record<string, string> = {
  gq: 'Tự nhớ lại',
  recog: 'Nhớ nghĩa',
  produce: 'Nhớ mặt chữ',
  choice: 'Nhận diện',
  cloze: 'Ngữ cảnh mới',
  colloc: 'Collocation',
  sense: 'Đa nghĩa',
  form: 'Họ từ',
  gex: 'Bài luyện',
  grecog: 'Nhớ quy tắc',
  gprod: 'Tự viết câu',
};

export const CUSTOM_OPTS: [string, string, string, number, string][] = [
  ['new', 'Học thêm từ mới', 'Vượt giới hạn hôm nay thêm', 10, 'từ'],
  ['ahead', 'Ôn trước hạn', 'Các từ sẽ đến hạn trong', 3, 'ngày tới (có tính vào lịch)'],
  ['weak', 'Luyện từ dễ quên nhất', 'Chọn', 20, 'từ có khả năng nhớ thấp nhất'],
  ['hard', 'Luyện từ khó', 'Từ đã từng quên hoặc độ khó cao, tối đa', 30, 'từ'],
  ['star', 'Luyện từ đã đánh dấu ★', 'Tối đa', 50, 'từ'],
  ['recent', 'Luyện từ mới thêm gần đây', 'Thêm trong', 7, 'ngày qua'],
  ['all', 'Luyện toàn bộ (cram trước kỳ thi)', 'Ngẫu nhiên tối đa', 40, 'từ'],
];

export interface GameMeta {
  name: string;
  desc: string;
  reward: number;
  ic: string;
  bg: string;
  pool?: string;
  need?: 'dictation' | 'sample';
  special?: boolean;
}

export const GAMES: Record<string, GameMeta> = {
  flash: { name: 'Flashcard', desc: 'Lật thẻ để học từ vựng', reward: 5, ic: '🃏', bg: '#24384a' },
  quiz: { name: 'Trắc nghiệm', desc: 'Chọn đáp án đúng', reward: 10, ic: '✅', bg: '#1f3d2c' },
  match: { name: 'Nối từ với nghĩa', desc: 'Ghép đôi từ vựng và nghĩa', reward: 10, ic: '🔗', bg: '#3a2c48' },
  type: { name: 'Gõ từ vựng', desc: 'Nhìn nghĩa và gõ từ tiếng Anh', reward: 10, ic: '⌨️', bg: '#3d3420' },
  listen: { name: 'Nghe viết', desc: 'Nghe phát âm và viết từ', reward: 15, ic: '🎧', bg: '#183a46' },
  colloc: { name: 'Collocation', desc: 'Chọn từ đi kèm đúng, tránh bẫy dịch từng chữ', reward: 10, ic: '🧲', bg: '#203a3a', pool: 'colloc' },
  gram: { name: 'Luyện ngữ pháp', desc: 'Bài tập trộn nhiều cấu trúc xen kẽ', reward: 15, ic: '🧩', bg: '#33264a', pool: 'grammar' },
  speak: { name: 'Luyện nói', desc: 'Đọc to từ, máy nghe và chấm', reward: 15, ic: '🎤', bg: '#45262a', need: 'dictation' },
  mix: { name: 'Hỗn hợp', desc: 'Trộn trắc nghiệm, gõ từ và nghe viết', reward: 20, ic: '🎲', bg: '#2f3346', special: true },
  flappy: { name: 'Flappy Word', desc: 'Vỗ cánh bay qua cánh cửa ghi đúng từ', reward: 20, ic: '🐤', bg: '#3d3a1c', special: true },
  monkey: { name: 'Giải cứu khỉ', desc: 'Đoán chữ trước khi cá sấu đớp', reward: 20, ic: '🐒', bg: '#3b2a1c', special: true },
  sentence: { name: 'Đặt câu', desc: 'Tự viết câu với từ, AI chấm và sửa', reward: 20, ic: '✍️', bg: '#2a2f45', special: true, need: 'sample' },
  essay: { name: 'Viết đoạn văn', desc: 'Viết 4–6 câu dùng 4 từ đã học, AI chấm', reward: 25, ic: '📝', bg: '#2d3a24', special: true, need: 'sample' },
};

export const DECK_ICONS = ['📘', '📗', '📕', '📙', '🎯', '📷', '💬', '🎧', '✍️', '📄', '🎓', '🗣️', '📈', '🌿', '✈️', '💻', '🏥', '🍜', '🏠', '💼', '📰', '🧪', '⚽', '🎬', '⭐'];

export const TOPIC_PRESETS = [
  { name: 'TOEIC Part 1', icon: '📷', folder: 'TOEIC', topic: "TOEIC Part 1 photographs: describing people's actions, objects and positions in offices, streets, shops, warehouses, construction sites" },
  { name: 'TOEIC Part 2', icon: '💬', folder: 'TOEIC', topic: 'TOEIC Part 2 question-response: office requests, scheduling, locations, suggestions, indirect answers' },
  { name: 'TOEIC Part 3-4', icon: '🎧', folder: 'TOEIC', topic: 'TOEIC Parts 3-4: workplace conversations, announcements, meetings, travel, purchasing, deliveries' },
  { name: 'TOEIC Part 5-6', icon: '✍️', folder: 'TOEIC', topic: 'TOEIC Parts 5-6: business vocabulary tested in sentence completion (contracts, finance, HR, marketing, word forms)' },
  { name: 'TOEIC Part 7', icon: '📄', folder: 'TOEIC', topic: 'TOEIC Part 7 reading: emails, notices, advertisements, invoices, memos, articles' },
  { name: 'IELTS Writing Task 1', icon: '📈', folder: 'IELTS', topic: 'IELTS Writing Task 1: describing charts, trends, comparisons and processes' },
  { name: 'IELTS – Môi trường', icon: '🌿', folder: 'IELTS', topic: 'IELTS Writing Task 2 and Speaking: environment, climate change, pollution, sustainability' },
  { name: 'IELTS – Giáo dục', icon: '🎓', folder: 'IELTS', topic: 'IELTS Writing Task 2 and Speaking: education, schools, university, online learning' },
  { name: 'IELTS Speaking – Công việc', icon: '🗣️', folder: 'IELTS', topic: 'IELTS Speaking: work, career, studies, hometown, daily routine' },
  { name: 'Ngữ pháp TOEIC Part 5-6', icon: '🧩', folder: 'TOEIC', type: 'grammar', topic: 'Grammar most tested in TOEIC Part 5-6: word forms, verb tenses, relative clauses, prepositions vs conjunctions, participles, comparatives' },
  { name: 'Mẫu câu IELTS Writing Task 2', icon: '🖊️', folder: 'IELTS', type: 'phrase', topic: 'Useful phrases and sentence patterns for IELTS Writing Task 2: introducing opinions, contrasting, giving examples, concluding' },
  { name: 'Ngữ pháp IELTS band 7', icon: '🧩', folder: 'IELTS', type: 'grammar', topic: 'Complex grammar for IELTS band 7+: conditionals, inversion, cleft sentences, passive reporting structures, relative clauses' },
  { name: 'Câu giao tiếp công sở', icon: '💼', folder: 'Chủ đề', type: 'phrase', topic: 'Everyday workplace English: emails, meetings, polite requests, phone calls, small talk' },
  { name: 'Du lịch', icon: '✈️', folder: 'Chủ đề', topic: 'Travel: airports, hotels, sightseeing, directions, booking, problems on a trip' },
  { name: 'Công nghệ', icon: '💻', folder: 'Chủ đề', topic: 'Technology: devices, internet, social media, artificial intelligence, cybersecurity' },
  { name: 'Sức khoẻ', icon: '🏥', folder: 'Chủ đề', topic: 'Health: symptoms, doctors, hospitals, fitness, nutrition, mental health' },
];

export const METHOD = [
  {
    t: 'Biết một từ là biết 9 điều, không chỉ nghĩa',
    r: 'Paul Nation chia kiến thức về một từ thành 9 khía cạnh: âm thanh, mặt chữ, cấu tạo từ, mối nối chữ–nghĩa, khái niệm, liên tưởng, chức năng ngữ pháp, collocation và giới hạn sử dụng. Mỗi khía cạnh lại có hai mức: hiểu được và dùng được.',
    a: 'Thẻ được sắp theo Hình thức → Nghĩa → Cách dùng. Mỗi lần ôn, app chọn kiểu câu hỏi bạn ít luyện nhất (nhớ nghĩa, nhớ mặt chữ, ngữ cảnh mới, collocation, đa nghĩa, họ từ) để phủ đủ các khía cạnh.',
    src: [['Nation – Knowing a word (Cambridge)', 'https://resolve.cambridge.org/core/books/abs/learning-vocabulary-in-another-language/knowing-a-word/A663820BEC148D495A5B56E923CE3C37']],
  },
  {
    t: 'Tự lôi từ ra khỏi trí nhớ, đừng đọc lại',
    r: 'Khi so sánh, ngữ cảnh giàu thông tin giúp hiểu từ ngay lúc đó, nhưng việc nhớ lại mặt chữ và nghĩa về sau tốt hơn sau khi người học phải tự gợi nhớ (có phản hồi).',
    a: 'Mỗi lần gặp lại là một câu hỏi buộc bạn nhớ ra trước, rồi mới thấy đáp án. Câu điền chỗ trống dùng câu mới, không lặp lại đúng câu bạn đã đọc.',
    src: [['van den Broek et al. 2018 – Context enhances comprehension but retrieval enhances retention', 'https://research-portal.uu.nl/en/publications/contextual-richness-and-word-learning-context-enhances-comprehens/']],
  },
  {
    t: 'Giãn cách lần ôn',
    r: 'Phần lớn nghiên cứu về học từ vựng ngoại ngữ cho thấy học giãn cách tốt hơn học dồn một lần (có cả một phân tích gộp của Kim & Webb 2022).',
    a: 'Lịch ôn theo thuật toán FSRS: mỗi thẻ có độ khó và độ ổn định riêng, hẹn ngày ôn khi khả năng nhớ còn khoảng mức bạn chọn (mặc định 90%).',
    src: [['Zheng – tổng quan hiệu ứng giãn cách (SSLLT)', 'https://pressto.amu.edu.pl/index.php/ssllt/article/download/49487/44378/139556']],
  },
  {
    t: 'Cần nhiều lần gặp, nhất là để dùng được',
    r: 'Trong nghiên cứu của Webb (2007), gặp một từ 10 lần giúp nhận ra nghĩa rất tốt nhưng vẫn chưa đủ để dùng từ đó. Chất lượng ngữ cảnh ảnh hưởng tới nghĩa, còn số lần gặp ảnh hưởng nhiều tới mặt chữ.',
    a: 'Mỗi thẻ có bộ đếm “Đã gặp x/12 lần”, cộng dồn cả ôn tập và trò chơi. Khi đã nhớ, các câu hỏi chuyển sang chiều khó hơn: tự gõ từ, điền collocation, viết câu.',
    src: [['ESL Pod – tóm tắt Webb 2007', 'https://www.eslpod.com/research/how-words-are-learned/'], ['Webb 2008 – Reading in a Foreign Language', 'https://nflrc.hawaii.edu/rfl/item-detail/178']],
  },
  {
    t: 'Càng phải “động não” với từ, càng nhớ lâu',
    r: 'Giả thuyết Mức độ tham gia (Laufer & Hulstijn 2001): bài có nhu cầu, phải tìm kiếm và phải cân nhắc cách dùng giúp nhớ hơn. Phân tích gộp của Yanagisawa & Webb xếp hạng: viết đoạn văn > viết câu > điền từ > chỉ đọc.',
    a: 'Có trò “Viết đoạn văn” (dùng 4 từ đã học, AI chấm), “Đặt câu”, các câu điền từ trong ôn tập, và lời mời đặt “Câu của tôi” cho từng từ.',
    src: [['Yanagisawa – luận án phân tích gộp ILH', 'https://ir.lib.uwo.ca/etd/7440'], ['Hulstijn & Laufer – bằng chứng thực nghiệm', 'https://cris.haifa.ac.il/en/publications/some-empirical-evidence-for-the-involvement-load-hypothesis-in-vo/']],
  },
  {
    t: '…nhưng đừng bắt đặt câu ngay lần đầu',
    r: 'Barcroft (2004) thấy việc viết câu khi vừa gặp từ mới có thể cản trở việc học mặt chữ: não dồn sức cho nghĩa nên bỏ qua hình thức của từ (mô hình TOPRA).',
    a: 'Lần gặp đầu chỉ tập trung nghe, đọc, gõ lại từ một lần. Lời mời đặt câu chỉ xuất hiện sau khi bạn đã nhớ được từ ở ít nhất 2 lần ôn.',
    src: [['Barcroft 2004 – Effects of sentence writing', 'https://profiles.wustl.edu/en/publications/effects-of-sentence-writing-in-second-language-lexical-acquisitio/']],
  },
  {
    t: 'Từ nhiều nghĩa: học từ nghĩa cốt lõi',
    r: 'Verspoor & Lowie (2003): cho người học nghĩa cốt lõi (nghĩa gốc, cụ thể nhất) giúp đoán và nhớ lâu các nghĩa bóng tốt hơn. Nghiên cứu mới cho thấy học thêm một nghĩa phụ của từ quen khó ngang học một từ mới.',
    a: 'Thẻ có “Nghĩa cốt lõi” dạng hình ảnh, danh sách từng nghĩa kèm câu ví dụ, kiểu câu hỏi “Trong câu này từ mang nghĩa nào?”, và nút tách mỗi nghĩa thành thẻ riêng có lịch ôn riêng.',
    src: [['Verspoor & Lowie 2003 – Making sense of polysemous words', 'https://benjamins.com/online/ebop/publications/32960'], ['Gonzalez-Fernandez & Webb – Primary vs secondary meanings', 'https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/how-well-are-primary-and-secondary-meanings-of-l2-words-acquired/D8D404658168A1BCC7BB9906765DE5DF']],
  },
  {
    t: 'Collocation phải học có chủ đích, có đối chiếu tiếng Việt',
    r: 'Không có hướng dẫn tường minh thì phần lớn người học không tự học được collocation. Đối chiếu với tiếng mẹ đẻ và dịch giúp học collocation tốt (Laufer & Girsai 2008). Người Việt dùng đúng collocation “giống tiếng Việt” hơn hẳn những cụm “khác tiếng Việt”, và hay sai giới từ trong cụm động từ + danh từ.',
    a: 'Mỗi từ có 10 collocation nhóm theo mẫu (V + N, Adj + N…), cụm khác tiếng Việt được gắn nhãn ≠ TV kèm giải thích bẫy, mục “Người Việt hay sai”, kiểu câu hỏi điền collocation và trò chơi Collocation.',
    src: [['Laufer & Girsai 2008', 'https://cris.haifa.ac.il/en/publications/form-focused-instruction-in-second-language-vocabulary-learning-a/'], ['No Silver Bullet – dạy collocation', 'https://escholarship.org/uc/item/9hs2k98v'], ['Pham – collocation tương đồng/không tương đồng với người Việt', 'https://rupkatha.com/?p=12661']],
  },
  {
    t: 'Đừng học cùng lúc những từ quá giống nhau',
    r: 'Học cùng lúc các từ cùng nhóm nghĩa (đồng nghĩa, trái nghĩa, cùng loại) dễ gây nhầm lẫn chéo. Kết quả nghiên cứu có chỗ chưa thống nhất, nhưng Nakata & Suzuki (2019) ghi nhận nhiều lỗi nhầm lẫn hơn. Với collocation, nhóm không liên quan kèm đối chiếu tiếng Việt cho kết quả tốt nhất.',
    a: 'Bộ từ theo chủ đề (thematic) vẫn ổn, nhưng app tự giãn các từ đồng nghĩa hoặc trùng nghĩa tiếng Việt sang ngày khác khi giới thiệu từ mới.',
    src: [['Nakata & Suzuki 2019 – semantically related words', 'https://www.cambridge.org/core/product/F58BA8D70385603B9C42E408BFCB8A10'], ['Breslaw & Laufer – grouping collocations', 'https://cris.haifa.ac.il/en/publications/learning-new-collocations-the-effects-of-grouping-and-language-of/']],
  },
  {
    t: 'Mẹo nhớ và hình ảnh: dùng như đòn bẩy, không phải nạng',
    r: 'Phương pháp từ khoá (âm giống) giúp nhớ nhanh, nhưng một số thí nghiệm thấy quên nhanh hơn về sau. Kết hợp mẹo nhớ với việc tự gợi nhớ cho kết quả tốt hơn ở bài kiểm tra 4 tuần, và có tranh minh hoạ giúp nhớ lâu hơn.',
    a: 'Mẹo nhớ (âm giống, hình dung, gốc từ, dễ nhầm) và ảnh/AI vẽ hiện đầy đủ ở lần đầu. Khi đã nhớ, mẹo được thu gọn để bạn tự nhớ. Khi bạn quên, mẹo tự mở ra ngay.',
    src: [['Wang, Thomas & Ouellette 1992', 'https://stars.library.ucf.edu/scopus1990/1045'], ['Thomas & Wang 1996', 'https://stars.library.ucf.edu/scopus1990/2462'], ['Chiu & Hawkins 2023', 'https://doaj.org/article/035cb63742544fc19fcd8228faec5938']],
  },
  {
    t: 'Ngữ pháp: học quy tắc rõ ràng, luyện trộn lẫn',
    r: 'Phân tích gộp của Norris & Ortega (2000) cho thấy hướng dẫn tường minh hiệu quả hơn ngầm và hiệu quả bền lâu. Trộn bài tập nhiều cấu trúc xen kẽ giúp ghi nhớ dài hạn tốt hơn luyện từng cấu trúc một khối (Nakata & Suzuki 2019).',
    a: 'Thẻ Ngữ pháp có công thức, hình dung cốt lõi, khi nào dùng, phân biệt, lỗi người Việt hay mắc và 8 bài luyện. Khi ôn, bài luyện xuất hiện xen kẽ với từ vựng; trò “Luyện ngữ pháp” trộn nhiều cấu trúc trong một lượt.',
    src: [['Norris & Ortega 2000', 'https://vufind-test.katalog.k.utb.cz/SummonRecord/FETCH-LOGICAL-a5506-42d91e4f02957c96df2203a73511a6160850a7f06063a3e9c11b24dc8e8ca7173'], ['Tóm tắt Suzuki, Nakata & DeKeyser 2019', 'https://www.slideshare.net/MadisenHawes/a-summary-of-optimizing-second-language-practice-in-the-classroom-perspectives-from-cognitive-psychology']],
  },
  {
    t: 'Ngữ pháp: hiểu bản chất trước, rồi chia nhỏ để nhớ',
    r: 'Nguyên tắc số 1 của Wozniak (SuperMemo) là đừng học thuộc khi chưa hiểu, và nguyên tắc quan trọng nhất là mỗi thẻ chỉ hỏi một ý nhỏ (thông tin tối thiểu), dùng nhiều câu điền chỗ trống. Phương pháp dạy ngữ pháp dựa trên khái niệm (Concept-Based Instruction) dạy bản chất của cấu trúc qua sơ đồ khái niệm thay vì chỉ liệt kê quy tắc. Larsen-Freeman nhắc rằng ngữ pháp có ba mặt: hình thức, ý nghĩa và cách dùng.',
    a: 'Mỗi chủ điểm có một thẻ Tổng quan, sơ đồ tư duy và nhiều thẻ nhỏ chia theo loại: Bản chất, Công thức, Cách dùng, Phân biệt, Sửa lỗi, Điền vào câu. Thẻ nhỏ được giới thiệu theo thứ tự đó: hiểu trước, luyện sau.',
    src: [['Wozniak – Twenty rules of formulating knowledge', 'https://www.supermemo.com/en/archives1990-2015/articles/20rules'], ['Negueruela & Lantolf – Concept-based instruction', 'https://pure.psu.edu/en/publications/concept-based-instruction-and-the-acquisition-of-l2-spanish/'], ['Larsen-Freeman – Teaching Grammar', 'https://moodle.swarthmore.edu/pluginfile.php/1070773/mod_resource/content/1/Larsen-Freeman%202014%20-%20Teaching%20Grammar.pdf']],
  },
  {
    t: 'Biết quy tắc chưa đủ, phải luyện thành phản xạ',
    r: 'Theo lý thuyết thụ đắc kỹ năng (DeKeyser), kiến thức ngữ pháp bắt đầu là kiến thức “biết là” (tường minh), qua luyện tập có hệ thống mới chuyển thành kiến thức “biết cách” và dần tự động. Nghiên cứu về khoảng cách ôn cho ngữ pháp còn cho kết quả chưa thống nhất, nhưng luyện rải ra nhiều buổi vẫn là hướng an toàn.',
    a: 'Mỗi thẻ ngữ pháp có bài tập riêng (trắc nghiệm, điền, sửa lỗi, viết lại câu). Bài tập trộn nhiều chủ điểm, xen giữa từ vựng, theo lịch lặp lại ngắt quãng. Ở mức cao hơn là tự viết câu cho AI chấm.',
    src: [['DeKeyser & Criado – Automatization and skill acquisition', 'https://digitum.um.es/digitum/bitstream/10201/142072/1/DeKeyser%20and%20Criado_Automatization_Skill%20Acquisition%20and%20Practice%20in%20Second%20Language%20Acquisition_2013.pdf'], ['Tổng quan lag effect trong học ngữ pháp', 'https://www.cambridge.org/core/product/A9E9F6888901DBF1F2D7B52EC084C010/core-reader']],
  },
  {
    t: 'Sơ đồ tư duy: dùng để tự nhớ lại, không chỉ để vẽ',
    r: 'Karpicke & Blunt (2011, Science) thấy tự gợi nhớ cho kết quả học tốt hơn so với việc vẽ sơ đồ khái niệm khi đang nhìn tài liệu, kể cả khi bài kiểm tra là vẽ sơ đồ. Nhưng khi sơ đồ được dựng lại từ trí nhớ (không nhìn tài liệu), nó cũng hiệu quả như các hình thức gợi nhớ khác. Với từ vựng, nhiều nghiên cứu về sơ đồ ngữ nghĩa (semantic mapping) cho kết quả tích cực.',
    a: 'Sơ đồ tự tạo cho từng từ, từng bộ, từng chủ điểm ngữ pháp để có cái nhìn tổng quan. Chế độ “Che & nhớ lại” giấu các nhánh: bạn tự nói ra nội dung rồi mới bấm mở, biến sơ đồ thành bài gợi nhớ.',
    src: [['Karpicke & Blunt 2011 (PubMed)', 'https://pubmed.ncbi.nlm.nih.gov/21252317/'], ['Blunt & Karpicke 2014 – Retrieval-based concept mapping', 'https://andymatuschak.org/prompts/Blunt2014.pdf'], ['Feng et al. 2023 – Mind-mapping và từ vựng EFL', 'https://doaj.org/article/52150285a5b3423c887da87f9f6f6fb7']],
  },
];

export const FLOW: [string, string][] = [
  ['Gặp lần đầu', 'Nghe, nhìn ảnh, đọc nghĩa cốt lõi, gõ lại từ một lần.'],
  ['Nhận diện', 'Chọn đúng từ trong 4 lựa chọn, rồi nhớ nghĩa khi thấy từ.'],
  ['Tự nhớ ra', 'Từ nghĩa và gợi ý, tự gõ lại mặt chữ; điền vào câu mới.'],
  ['Dùng được', 'Điền collocation, chọn đúng nghĩa trong câu, chia đúng dạng từ.'],
  ['Biến thành của mình', 'Đặt câu về bản thân, viết đoạn văn; AI chấm và sửa.'],
];

export const GK: Record<string, { l: string; ic: string; d: string }> = {
  concept: { l: 'Bản chất', ic: '💡', d: 'Ý nghĩa cốt lõi, hình dung' },
  form: { l: 'Công thức', ic: '🧱', d: 'Cấu tạo câu' },
  use: { l: 'Cách dùng', ic: '🎯', d: 'Khi nào dùng' },
  contrast: { l: 'Phân biệt', ic: '⚖️', d: 'So với cấu trúc dễ nhầm' },
  error: { l: 'Sửa lỗi', ic: '🩹', d: 'Lỗi người Việt hay mắc' },
  cloze: { l: 'Điền vào câu', ic: '✏️', d: 'Áp dụng vào câu cụ thể' },
};
export const GK_ORDER = ['concept', 'form', 'use', 'contrast', 'error', 'cloze'];

export const GRAMMAR_PRESETS = [
  'Present perfect vs past simple',
  'Các thì tương lai (will, be going to, hiện tại tiếp diễn)',
  'Câu điều kiện loại 0, 1, 2, 3',
  'Mệnh đề quan hệ (who, which, that, whose)',
  'Câu bị động',
  'Câu tường thuật',
  'So sánh hơn và so sánh nhất',
  'Gerund vs to-infinitive',
  'Mạo từ a / an / the',
  'Đảo ngữ',
  'Động từ khuyết thiếu (must, should, might…)',
  'Giới từ chỉ thời gian in / on / at',
];

export function sameMeaningCheck(a?: string, b?: string): boolean {
  return !!a && !!b && norm(a) === norm(b);
}
