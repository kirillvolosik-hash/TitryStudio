// Мрачные картинки для фона «Силуэта»: коллекция музея Метрополитен на archive.org
// (Кирилл: «именно отсюда» — archive.org/details/metropolitanmuseumofart-gallery, запрос gothic art).
// Поиск по словам выдаёт там мебель, латы и чертежи, поэтому работы отобраны глазами (2026-12-23):
// соборы, руины аббатств, «Тюрьмы» Пиранези, Дюрер, Редон, лунные ночи, шторм.
// Уже показанные не повторяются, пока не пройдут все.
// Строка: [страница на archive.org, файл, ширина, высота, поля бумаги [слева, сверху, справа, снизу] в долях, название]
import fs from "node:fs";
import path from "node:path";

const LIST = [
  ["mma_still_life_with_a_skull_and_a_writing_quill_435904", "435904.jpg", 3811, 2569, [0.03, 0.025, 0.028, 0.069], "Still Life with a Skull and a Writing Quill"],
  ["mma_mother_and_child_by_the_sea_438954", "438954.jpg", 3460, 2657, [0.019, 0.239, 0.019, 0.256], "Mother and Child by the Sea"],
  ["mma_view_from_the_citadel_ramparts_in_copenhagen_by_moonlight_438952", "438952.jpg", 3197, 3779, [0.019, 0.019, 0.038, 0.019], "View from the Citadel Ramparts in Copenhagen by Moonlight"],
  ["mma_gothic_chapel_438627", "438627.jpg", 1622, 1927, [0.018, 0.018, 0.019, 0.019], "Gothic Chapel"],
  ["mma_gothic_windows_in_the_ruins_of_the_monastery_at_oybin_439122", "439122.jpg", 3044, 3812, [0.258, 0.019, 0.25, 0.019], "Gothic Windows in the Ruins of the Monastery at Oybin"],
  ["mma_salisbury_cathedral__the_nave_from_the_south_transept_283081", "283081.jpg", 3828, 3739, [0.019, 0.026, 0.021, 0.02], "Salisbury Cathedral - The Nave, from the South Transept"],
  ["mma_moonlight_wood_island_light_11127", "11127.jpg", 3909, 2970, [0.019, 0.018, 0.019, 0.024], "Moonlight, Wood Island Light"],
  ["mma_moonlight_339801", "339801.jpg", 3806, 2225, [0.019, 0.02, 0.02, 0.023], "Moonlight"],
  ["mma_adoration_of_the_shepherds__a_night_piece_359896", "359896.jpg", 3559, 2652, [0.051, 0.047, 0.048, 0.046], "Adoration of the Shepherds: A Night Piece"],
  ["mma_ischia_and_the_bay_of_naples_by_moonlight_439400", "439400.jpg", 3908, 2690, [0.034, 0.044, 0.032, 0.039], "Ischia and the Bay of Naples by Moonlight"],
  ["mma_interior_of_a_gothic_church_at_night_437189", "437189.jpg", 2783, 3555, [0.221, 0.018, 0.141, 0.018], "Interior of a Gothic Church at Night"],
  ["mma_the_star_of_kings_a_night_piece_391949", "391949.jpg", 3782, 2609, [0.066, 0.083, 0.054, 0.078], "The Star of Kings: A Night Piece"],
  ["mma_the_river_elbe_downstream_of_hamburg_by_moonlight_366205", "366205.jpg", 3766, 2549, [0.033, 0.029, 0.03, 0.031], "The River Elbe Downstream of Hamburg by Moonlight"],
  ["mma_bonaventure_cemetery_four_miles_from_savannah_286658", "286658.jpg", 1364, 1759, [0.018, 0.018, 0.018, 0.018], "Bonaventure Cemetery, Four Miles from Savannah"],
  ["mma_saintmaclou_rouen_282163", "282163.jpg", 1125, 1520, [0.018, 0.018, 0.046, 0.052], "Saint-Maclou, Rouen"],
  ["mma_hotel_de_cluny_paris_271964", "271964.jpg", 2789, 3722, [0.029, 0.084, 0.028, 0.125], "Hotel de Cluny, Paris"],
  ["mma_arles_cloitre_st_trophime_283136", "283136.jpg", 3803, 3162, [0.035, 0.036, 0.034, 0.094], "Arles, Cloitre St. Trophime"],
  ["mma_the_vague_glimmer_of_a_head_suspended_in_space_369639", "369639.jpg", 2632, 3639, [0.044, 0.045, 0.047, 0.096], "The vague glimmer of a head suspended in space"],
  ["mma_the_tomb_of_sir_walter_scott_in_dryburgh_abbey_282007", "282007.jpg", 3779, 3567, [0.024, 0.158, 0.024, 0.108], "The Tomb of Sir Walter Scott, in Dryburgh Abbey"],
  ["mma_the_vision_of_hell_inferno_338114", "338114.jpg", 3094, 3824, [0.052, 0.04, 0.052, 0.053], "The Vision of Hell (Inferno)"],
  ["mma_knight_death_and_the_devil_336223", "336223.jpg", 3096, 4000, [0.035, 0.104, 0.032, 0.029], "Knight, Death, and the Devil"],
  ["mma_interior_of_a_gothic_church_at_night_437188", "437188.jpg", 2601, 2097, [0.258, 0.071, 0.018, 0.018], "Interior of a Gothic Church at Night"],
  ["mma_cloisters_of_the_church_of_saint_john_of_the_kings_toledo_spain_266109", "266109.jpg", 2858, 3722, [0.029, 0.026, 0.026, 0.258], "[Cloisters of the Church of Saint John of the Kings, Toledo, Spain]"],
  ["mma_moonlight_on_mount_lafayette_new_hampshire_11900", "11900.jpg", 1712, 1032, [0.022, 0.029, 0.026, 0.025], "Moonlight on Mount Lafayette, New Hampshire"],
  ["mma_the_pier_with_a_lamp_from_carceri_dinvenzione_imaginary_prisons_362463", "362463.jpg", 3751, 2833, [0.03, 0.031, 0.03, 0.034], "The Pier with a Lamp, from Carceri d'invenzione (Imaginary Prisons)"],
  ["mma_the_pier_with_chains_from_carceri_dinvenzione_imaginary_prisons_362799", "362799.jpg", 3779, 2799, [0.031, 0.032, 0.029, 0.035], "The Pier with Chains, from Carceri d'invenzione (Imaginary Prisons)"],
  ["mma_prisoners_on_a_projecting_platform_from_carceri_dinvenzione_imaginary_pri_362671", "362671.jpg", 3759, 2877, [0.032, 0.037, 0.03, 0.03], "Prisoners on a Projecting Platform, from Carceri d'invenzione (Imagina"],
  ["mma_the_grand_piazza_from_carceri_dinvenzione_imaginary_prisons_362794", "362794.jpg", 2927, 3806, [0.04, 0.032, 0.038, 0.035], "The Grand Piazza, from Carceri d'invenzione (Imaginary Prisons)"],
  ["mma_the_gothic_arch_from_carceri_dinvenzione_imaginary_prisons_362798", "362798.jpg", 3709, 2830, [0.033, 0.033, 0.029, 0.032], "The Gothic Arch, from Carceri d'invenzione (Imaginary Prisons)"],
  ["mma_fountains_abbey__the_church_cloister_and_hospitium_291376", "291376.jpg", 1997, 2363, [0.035, 0.257, 0.032, 0.026], "Fountains Abbey. The Church, Cloister and Hospitium"],
  ["mma_moonlight_12833", "12833.jpg", 2211, 1359, [0.019, 0.257, 0.018, 0.018], "Moonlight"],
  ["mma_the_round_tower_from_carceri_dinvenzione_imaginary_prisons_337725", "337725.jpg", 2883, 3750, [0.039, 0.04, 0.04, 0.034], "The Round Tower, from Carceri d'invenzione (Imaginary Prisons)"],
  ["mma_tintern_abbey_by_moonlight_359576", "359576.jpg", 2482, 1591, [0.023, 0.258, 0.02, 0.024], "Tintern Abbey by Moonlight"],
  ["mma_the_sawhorse_from_carceri_dinvenzione_imaginary_prisons_362796", "362796.jpg", 3774, 2814, [0.034, 0.031, 0.028, 0.037], "The Sawhorse, from Carceri d'invenzione (Imaginary Prisons)"],
  ["mma_the_staircase_with_trophies_from_carceri_dinvenzione_imaginary_prisons_362676", "362676.jpg", 2793, 3773, [0.04, 0.037, 0.037, 0.032], "The Staircase with Trophies, from Carceri d'invenzione (Imaginary Pris"],
  ["mma_the_smoking_fire_from_carceri_dinvenzione_imaginary_prisons_362795", "362795.jpg", 2775, 3710, [0.036, 0.032, 0.036, 0.029], "The Smoking Fire, from Carceri d'invenzione (Imaginary Prisons)"],
  ["mma_virgils_tomb_with_a_view_of_the_bay_of_naples_in_the_moonlight_382342", "382342.jpg", 2477, 3600, [0.043, 0.031, 0.042, 0.036], "Virgil's Tomb with a View of the Bay of Naples in the Moonlight"],
  ["mma_the_arch_with_a_shell_ornament_from_carceri_dinvenzione_imaginary_prisons_362645", "362645.jpg", 3797, 2815, [0.037, 0.034, 0.032, 0.032], "The Arch with a Shell Ornament, from Carceri d'invenzione (Imaginary P"],
  ["mma_the_well_from_carceri_dinvenzione_imaginary_prisons_362670", "362670.jpg", 3738, 2749, [0.032, 0.035, 0.034, 0.035], "The Well, from Carceri d'invenzione (Imaginary Prisons)"],
  ["mma_the_giant_wheel_from_carceri_dinvenzioni_imaginary_prisons_362675", "362675.jpg", 2812, 3766, [0.041, 0.031, 0.037, 0.035], "The Giant Wheel, from Carceri d'invenzioni (Imaginary Prisons)"],
  ["mma_little_hell_gate_harlem_380996", "380996.jpg", 3757, 2438, [0.072, 0.062, 0.062, 0.076], "Little Hell Gate, Harlem"],
  ["mma_saint_michael_fighting_the_dragon_from_the_apocalypse_360117", "360117.jpg", 2720, 3767, [0.031, 0.031, 0.036, 0.258], "Saint Michael Fighting the Dragon, from The Apocalypse"],
  ["mma_pilgrim_from_a_sublunar_world_369634", "369634.jpg", 2532, 3636, [0.048, 0.051, 0.044, 0.094], "Pilgrim from a sublunar world"],
  ["mma_landscape_with_storm_385399", "385399.jpg", 3526, 2851, [0.079, 0.086, 0.076, 0.166], "Landscape with Storm"],
  ["mma_and_over_there_the_astral_idol_the_apotheosis_369640", "369640.jpg", 2432, 3663, [0.063, 0.042, 0.049, 0.257], "And over there, the Astral Idol, the Apotheosis"],
  ["mma_two_men_contemplating_the_moon_438417", "438417.jpg", 3809, 3057, [0.019, 0.03, 0.019, 0.024], "Two Men Contemplating the Moon"],
  ["mma_night_time_337030", "337030.jpg", 3369, 2747, [0.058, 0.076, 0.07, 0.081], "Night Time"],
  ["mma_ruins_of_rr_bridge_bull_run_267919", "267919.jpg", 2542, 1906, [0.028, 0.03, 0.028, 0.028], "Ruins of RR Bridge. Bull Run"],
  ["mma_interior_view_of_the_ancient_temple_of_bacchus_now_the_church_of_s_urbano_363050", "363050.jpg", 3806, 2672, [0.034, 0.035, 0.032, 0.082], "Interior view of the ancient Temple of Bacchus, now the church of S. U"],
  ["mma_fountains_abbey__the_refectory_and_kitchen_291369", "291369.jpg", 2028, 2447, [0.033, 0.12, 0.034, 0.031], "Fountains Abbey. The Refectory and Kitchen"],
  ["mma_the_petit_pont_paris_371687", "371687.jpg", 2670, 3620, [0.06, 0.167, 0.058, 0.096], "The Petit Pont, Paris"],
  ["mma_rievaulx_abbey_the_high_altar_286435", "286435.jpg", 3038, 2952, [0.042, 0.128, 0.052, 0.127], "Rievaulx Abbey, the High Altar"],
  ["mma_fountains_abbey__interior_of_the_choir_291381", "291381.jpg", 2046, 2539, [0.049, 0.124, 0.046, 0.052], "Fountains Abbey. Interior of the Choir"],
  ["mma_the_old_entrance_to_the_palais_de_justice_paris_371676", "371676.jpg", 1814, 1850, [0.187, 0.104, 0.128, 0.107], "The Old Entrance to the Palais de Justice, Paris"],
  ["mma_hadrians_villa_the_canopus_avanzi_del_tempio_dio_canopo_nella_villa_adria_363894", "363894.jpg", 3795, 2929, [0.032, 0.085, 0.033, 0.031], "Hadrian's Villa: The Canopus (Avanzi del Tempio Dio Canopo nella Villa"],
  ["mma_haughmond_abbey_265788", "265788.jpg", 3948, 3304, [0.035, 0.058, 0.083, 0.114], "Haughmond Abbey"],
  ["mma_the_church_of_st_etiennedumont_paris_371709", "371709.jpg", 1488, 2716, [0.075, 0.197, 0.053, 0.049], "The Church of St. Etienne-du-Mont, Paris"],
  ["mma_church_interior_372646", "372646.jpg", 3730, 2833, [0.051, 0.045, 0.043, 0.05], "Church Interior"],
  ["mma_organ_screen_york_minster_265736", "265736.jpg", 3845, 3221, [0.033, 0.034, 0.1, 0.114], "Organ Screen, York Minster"],
  ["mma_rievaulx_abbey_yorkshire_373905", "373905.jpg", 2601, 3678, [0.026, 0.026, 0.036, 0.024], "Rievaulx Abbey, Yorkshire"],
  ["mma_the_entrance_hall_of_the_regensburg_synagogue_336256", "336256.jpg", 2545, 3630, [0.042, 0.039, 0.038, 0.034], "The Entrance Hall of the Regensburg Synagogue"],
  ["mma_rivaux_abbey_yorkshire_from_liber_studiorum_part_x_359775", "359775.jpg", 2565, 1898, [0.094, 0.117, 0.096, 0.136], "Rivaux Abbey, Yorkshire, from Liber Studiorum, part X"],
  ["mma_another_view_of_the_temple_of_teh_sibyl_in_tivoli_from_vedute_di_roma_roma_363327", "363327.jpg", 3762, 2691, [0.033, 0.074, 0.257, 0.035], "Another view of the Temple of teh Sibyl in Tivoli, from Vedute di Roma"],
  ["mma_rivaulx_abbey__looking_across_the_choir_291387", "291387.jpg", 2028, 2434, [0.031, 0.034, 0.033, 0.029], "Rivaulx Abbey. Looking Across the Choir"],
  ["mma_the_vampire_360188", "360188.jpg", 1940, 2392, [0.118, 0.137, 0.138, 0.09], "The Vampire"],
  ["mma_fountains_abbey__the_church_and_chapter_house_291377", "291377.jpg", 1893, 2405, [0.032, 0.258, 0.033, 0.03], "Fountains Abbey. The Church and Chapter House"],
  ["mma_hadrians_villa_the_piazza_doro_piazza_of_gold_veduta_degli_avanzi_dell_364372", "364372.jpg", 3808, 2902, [0.034, 0.038, 0.036, 0.038], "Hadrian's Villa: The Piazza d'Oro (Piazza of Gold) (Veduta degli Avanz"],
  ["mma_the_socalled_temple_of_salus_on_the_road_to_albano_tempio_antico_volgarme_363329", "363329.jpg", 3768, 2801, [0.039, 0.052, 0.251, 0.043], "The so-called Temple of Salus, on the road to Albano (Tempio antico vo"],
  ["mma_view_of_a_ruined_english_abbey_11089", "11089.jpg", 1756, 2264, [0.018, 0.018, 0.018, 0.018], "View of a Ruined English Abbey"],
  ["mma_roslin_chapel_south_porch_283078", "283078.jpg", 3023, 2535, [0.035, 0.044, 0.03, 0.04], "Roslin Chapel, South Porch"],
  ["mma_south_portal_chartres_cathedral_283734", "283734.jpg", 2849, 3901, [0.031, 0.024, 0.142, 0.084], "[South Portal, Chartres Cathedral]"],
  ["mma_rivaulx_abbey__interior_of_the_choir_291386", "291386.jpg", 2036, 2456, [0.031, 0.033, 0.031, 0.029], "Rivaulx Abbey. Interior of the Choir"],
  ["mma_etude_de_ciel_286336", "286336.jpg", 3907, 2886, [0.027, 0.029, 0.027, 0.029], "Etude de ciel"],
  ["mma_wenlock_abbey_265779", "265779.jpg", 3896, 3338, [0.189, 0.176, 0.027, 0.111], "Wenlock Abbey"],
  ["mma_interior_view_of_strasbourg_cathedral_355429", "355429.jpg", 2703, 3702, [0.038, 0.032, 0.044, 0.027], "Interior View of Strasbourg Cathedral"],
  ["mma_rivaulx_abbey__doorway_of_the_refectory_291389", "291389.jpg", 2036, 2465, [0.032, 0.039, 0.029, 0.032], "Rivaulx Abbey. Doorway of the Refectory"],
  ["mma_la_rue_des_chantres_rue_des_chantres_paris_376702", "376702.jpg", 1746, 3265, [0.157, 0.167, 0.16, 0.079], "La Rue des Chantres (Rue des Chantres, Paris)"],
  ["mma_frontispiece_prima_parte_di_architetturee_prospettive_360050", "360050.jpg", 2610, 3641, [0.045, 0.104, 0.045, 0.039], "Frontispiece: Prima Parte di Architetture,e Prospettive"],
  ["mma_arch_of_drusus_at_the_porta_s_sebastiano_in_rome_arco_di_druso_alla_porta__365364", "365364.jpg", 3942, 1980, [0.242, 0.044, 0.032, 0.041], "Arch of Drusus at the Porta S. Sebastiano in Rome (Arco di Druso alla "],
  ["mma_the_apse_of_notredame_paris_376646", "376646.jpg", 3885, 2430, [0.123, 0.258, 0.136, 0.233], "The Apse of Notre-Dame, Paris"],
  ["mma_rivaulx_abbey__general_view_from_the_south_291385", "291385.jpg", 2725, 4000, [0.122, 0.258, 0.195, 0.221], "Rivaulx Abbey. General View from the South"],
  ["mma_landscape_with_clouds_282040", "282040.jpg", 1888, 1340, [0.019, 0.018, 0.019, 0.018], "[Landscape with Clouds]"],
  ["mma_remains_of_a_covered_portico_or_a_cryptoporticus_in_a_villa_of_domitian_f_363328", "363328.jpg", 3792, 2694, [0.182, 0.257, 0.036, 0.038], "Remains of a covered portico, or a cryptoporticus, in a villa of Domit"],
];

const UA = "TitryStudio/1.0";
const mix = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);

// dir — папка для файлов; get — загрузка из сети; shrink(файл) — уменьшить большой скан (может не уметь)
export const createGothic = ({ dir, get, shrink }) => {
  const fileOf = (id) => path.join(dir, `ia-${id.slice(-60)}.jpg`);
  const here = (x) => fs.existsSync(fileOf(x[0]));
  const load = async ([id, name]) => {
    const file = fileOf(id);
    let last;
    // первый путь иногда зависает — тогда быстро идём вторым
    for (const [way, ms] of [["cors", 20000], ["download", 45000]]) {
      try {
        const r = await get(`https://archive.org/${way}/${id}/${encodeURIComponent(name)}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(ms) });
        if (!r.ok) throw new Error(`archive.org ответил ${r.status}`);
        const b = Buffer.from(await r.arrayBuffer());
        // целый JPEG: начинается с FFD8, в самом конце FFD9 (бывает, что соединение рвётся на середине)
        if (b.length < 20000 || b[0] !== 0xff || b[1] !== 0xd8 || b.subarray(-64).indexOf(Buffer.from([0xff, 0xd9])) < 0) throw new Error("картинка пришла не целиком");
        const tmp = file.replace(/\.jpg$/, `.${process.pid}-${Math.random().toString(36).slice(2, 7)}.tmp.jpg`);
        fs.writeFileSync(tmp, b);
        try {
          await shrink?.(tmp);
        } catch (e) {
          console.error("Уменьшить картинку не вышло, беру как есть:", e.message);
        }
        fs.renameSync(tmp, file);
        return;
      } catch (e) {
        last = e;
      }
    }
    throw last;
  };
  // запас на следующий раз: 8 ещё не показанных картинок, тихо и по одной
  let stocking = false;
  const stock = async (left) => {
    if (stocking) return;
    stocking = true;
    let need = 8 - left.filter(here).length;
    let fails = 0;
    for (const x of mix(left.filter((y) => !here(y)))) {
      if (need <= 0 || fails >= 2) break;
      try {
        await load(x);
        need--;
      } catch {
        fails++;
      }
    }
    stocking = false;
  };
  const toPic = ([id, , w, h, crop, title]) => ({
    id,
    name: title,
    url: `/media/auto/${encodeURIComponent(path.basename(fileOf(id)))}`,
    w,
    h,
    crop,
    license: "public domain",
    page: `https://archive.org/details/${id}`,
    role: "back",
  });
  // seen — что уже показывали; возвращает картинки и новый список показанных
  return async (count, exclude, seen) => {
    const no = new Set(exclude);
    let old = new Set(seen);
    const all = LIST.filter((x) => !no.has(x[0]));
    // сначала те, что уже скачаны про запас: они появляются сразу
    const fresh = mix(all.filter((x) => !old.has(x[0])));
    let queue = [...fresh.filter(here), ...fresh.filter((x) => !here(x))];
    if (queue.length < count) {
      // прошли весь список — начинаем заново: сначала непоказанные, потом остальные
      queue = [...queue, ...mix(all.filter((x) => old.has(x[0])))];
      old = new Set();
    }
    const out = [];
    let err = null;
    // по три сразу; не скачалась — берём следующую, но не больше шести неудач (нет интернета)
    let fails = 0;
    let busy = 0;
    const worker = async () => {
      while (out.length + busy < count && queue.length && fails < 6) {
        const x = queue.shift();
        busy++;
        try {
          if (!here(x)) await load(x);
          out.push(x);
        } catch (e) {
          fails++;
          err = e;
          console.error("Картинка с archive.org:", x[0], e.message);
        } finally {
          busy--;
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    // интернет подвёл — добираем из уже скачанных
    if (out.length < count) out.push(...mix(all.filter((x) => here(x) && !out.includes(x))).slice(0, count - out.length));
    if (!out.length) throw new Error(err ? `archive.org не отвечает (${err.message})` : "картинок не осталось");
    for (const x of out) old.add(x[0]);
    void stock(LIST.filter((x) => !old.has(x[0]) && !no.has(x[0])));
    return { pics: out.map(toPic), seen: [...old] };
  };
};
