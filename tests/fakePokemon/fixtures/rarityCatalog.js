// Supplement the seed snapshot for the July 2026 survey without changing seed data.
const catalog = structuredClone(require('../../pokemon.json'));
const byId = new Map(catalog.map((pokemon) => [pokemon.pokemon_id, pokemon]));

for (const id of [960, 961]) {
  byId.get(id).shiny_available = 1;
  byId.get(id).date_shiny_available = '2025-07-29';
}

for (const id of [650, 651, 652]) {
  byId.get(id).date_shadow_available = '2026-01-23';
  byId.get(id).date_shiny_shadow_available = '2026-03-03';
}

for (const id of [20, 33, 37, 38, 54, 55, 143, 281, 403]) {
  const costume = byId.get(id).costumes.find((item) => item.shadow_costume);
  costume.shadow_costume.date_shiny_available = '2026-03-03';
  costume.shadow_costume.image_url_shiny_shadow_costume = `/fixtures/shiny_shadow_${id}.png`;
}

byId.get(25).costumes.push({
  costume_id: 329,
  name: 'team_instinct_hat',
  date_available: '2026-06-04',
  shiny_available: 1,
  date_shiny_available: '2026-06-04',
  image_url_shiny: '/fixtures/shiny_team_instinct_hat.png',
});

// These species had shiny forms before their shiny Gigantamax releases.
for (const [id, shinyDate, maxDate] of [
  [812, '2026-01-18', '2025-05-29'],
  [815, '2026-03-14', '2025-06-05'],
  [818, '2026-07-04', '2025-06-12'],
]) {
  const pokemon = byId.get(id);
  pokemon.shiny_available = 1;
  pokemon.date_shiny_available = shinyDate;
  Object.assign(pokemon.max[0], {
    gigantamax: 1,
    gigantamax_release_date: maxDate,
    shiny_gigantamax_image_url: `/fixtures/shiny_gigantamax_${id}.png`,
  });
}

catalog.push({
  pokemon_id: 861, pokedex_number: 861, name: 'Grimmsnarl',
  available: 1, shiny_available: 1, date_available: '2025-11-07', date_shiny_available: '2025-11-07',
  max: [{
    gigantamax: 1, gigantamax_release_date: '2025-11-07',
    shiny_gigantamax_image_url: '/fixtures/shiny_gigantamax_861.png',
  }],
}, {
  pokemon_id: 884, pokedex_number: 884, name: 'Duraludon',
  available: 1, shiny_available: 1, date_available: '2025-09-30', date_shiny_available: '2025-09-30',
  max: [{ dynamax: 1, dynamax_release_date: '2025-09-30' }],
});

module.exports = catalog;
