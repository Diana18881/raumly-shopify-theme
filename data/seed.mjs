// Seeds a Shopify dev store with Raumly demo data via `shopify store execute` (Admin GraphQL 2026-07).
// Usage:  node data/seed.mjs <store>.myshopify.com
// Needs:  shopify store auth --store <store> --scopes read_products,write_products,read_publications,write_publications,read_online_store_navigation,write_online_store_navigation,read_locales,write_locales,read_markets_home,read_metaobject_definitions,write_metaobject_definitions,read_metaobjects,write_metaobjects
// Safe to re-run: products are upserted by handle, existing definitions/collections are skipped.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const store = process.argv[2];
if (!store || !store.endsWith('.myshopify.com')) {
  console.error('Usage: node data/seed.mjs <store>.myshopify.com');
  process.exit(1);
}

const here = dirname(fileURLToPath(import.meta.url));
const gql = (name) => join(here, 'graphql', `${name}.graphql`);
const rooms = JSON.parse(readFileSync(join(here, 'rooms.json'), 'utf8'));

function run(name, variables = {}, { mutation = false } = {}) {
  const args = ['-y', '@shopify/cli@latest', 'store', 'execute', '--store', store, '--version', '2026-07',
    '--query-file', gql(name), '--variables', JSON.stringify(variables), '--json', '--no-input'];
  if (mutation) args.push('--allow-mutations');
  const out = execFileSync('npx', args, { encoding: 'utf8', env: { ...process.env, SHOPIFY_CLI_NO_ANALYTICS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const json = JSON.parse(out.slice(out.indexOf('{')));
  return json.data ?? json;
}

function check(label, payload) {
  const errors = (payload?.userErrors ?? []).filter((e) => e.code !== 'TAKEN');
  if (errors.length) throw new Error(`${label}: ${JSON.stringify(errors)}`);
}

const money = (n) => n.toFixed(2);
const durations = (room) => room.unit === 'Tag'
  ? [['1 Tag', 1], ['2 Tage', 1.8], ['Wochenende', 2.5]]
  : [['1 Stunde', 1], ['Halber Tag (4 Std.)', 3.5], ['Ganzer Tag (8 Std.)', 6]];

// 1. Metafield definitions (custom namespace, read by snippets/room-card.liquid)
const definitions = [
  ['district', 'Bezirk', 'single_line_text_field'],
  ['area', 'Fläche (m²)', 'number_integer'],
  ['capacity', 'Max. Personen', 'number_integer'],
  ['price_unit', 'Preiseinheit', 'single_line_text_field'],
];
for (const [key, name, type] of definitions) {
  const res = run('metafield-definition-create', {
    definition: { name, namespace: 'custom', key, type, ownerType: 'PRODUCT', pin: true },
  }, { mutation: true });
  check(`definition ${key}`, res.metafieldDefinitionCreate);
  console.log(`✓ metafield definition custom.${key}`);
}

// 1b. Amenities as metaobjects (type "amenity") + product list reference custom.amenities
const amenities = JSON.parse(readFileSync(join(here, 'amenities.json'), 'utf8'));
const createdDefinition = run('metaobject-definition-create', {
  definition: {
    type: 'amenity',
    name: 'Ausstattung',
    displayNameKey: 'name',
    access: { storefront: 'PUBLIC_READ' },
    fieldDefinitions: [
      { key: 'name', name: 'Name', type: 'single_line_text_field', required: true },
      { key: 'icon', name: 'Icon', type: 'single_line_text_field' },
    ],
  },
}, { mutation: true }).metaobjectDefinitionCreate;
check('amenity definition', createdDefinition);
const amenityDefinitionId = createdDefinition.metaobjectDefinition?.id
  ?? run('metaobject-definition-by-type', { type: 'amenity' }).metaobjectDefinitionByType.id;
console.log('✓ metaobject definition amenity');

const amenityIds = {};
for (const amenity of amenities) {
  const res = run('metaobject-upsert', {
    handle: { type: 'amenity', handle: amenity.handle },
    metaobject: { fields: [{ key: 'name', value: amenity.name }, { key: 'icon', value: amenity.icon }] },
  }, { mutation: true }).metaobjectUpsert;
  check(`amenity ${amenity.handle}`, res);
  amenityIds[amenity.handle] = res.metaobject.id;
}
console.log(`✓ ${amenities.length} amenities`);

check('definition amenities', run('metafield-definition-create', {
  definition: {
    name: 'Ausstattung', namespace: 'custom', key: 'amenities', type: 'list.metaobject_reference', ownerType: 'PRODUCT', pin: true,
    validations: [{ name: 'metaobject_definition_id', value: amenityDefinitionId }],
  },
}, { mutation: true }).metafieldDefinitionCreate);
console.log('✓ metafield definition custom.amenities');

// 2. Online Store publication
const publications = run('publications').publications.nodes;
const onlineStore = publications.find((p) => /online store|onlineshop/i.test(p.catalog?.title ?? ''));
if (!onlineStore) throw new Error(`Online Store publication not found: ${JSON.stringify(publications)}`);
const publish = (id) => check('publish', run('publish', { id, input: [{ publicationId: onlineStore.id }] }, { mutation: true }).publishablePublish);

// 3. Rooms (products) with variants, metafields and photos
for (const room of rooms) {
  const options = durations(room);
  const res = run('product-set', {
    identifier: { handle: room.handle },
    input: {
      handle: room.handle,
      title: room.title,
      descriptionHtml: room.description,
      productType: room.type,
      vendor: 'Raumly',
      tags: room.tags,
      status: 'ACTIVE',
      productOptions: [{ name: 'Dauer', values: options.map(([name]) => ({ name })) }],
      variants: options.map(([name, factor]) => ({
        optionValues: [{ optionName: 'Dauer', name }],
        price: money(Math.round(room.basePrice * factor)),
        inventoryPolicy: 'CONTINUE',
        inventoryItem: { requiresShipping: false, tracked: false },
      })),
      metafields: [
        { namespace: 'custom', key: 'district', type: 'single_line_text_field', value: room.district },
        { namespace: 'custom', key: 'area', type: 'number_integer', value: String(room.area) },
        { namespace: 'custom', key: 'capacity', type: 'number_integer', value: String(room.capacity) },
        { namespace: 'custom', key: 'price_unit', type: 'single_line_text_field', value: room.unit },
        ...(room.amenities?.length
          ? [{ namespace: 'custom', key: 'amenities', type: 'list.metaobject_reference', value: JSON.stringify(room.amenities.map((h) => amenityIds[h])) }]
          : []),
      ],
      files: room.images.map((img) => ({ originalSource: img.url, alt: img.alt, contentType: 'IMAGE' })),
    },
  }, { mutation: true });
  check(`product ${room.handle}`, res.productSet);
  publish(res.productSet.product.id);
  console.log(`✓ room ${room.title}`);
}

// 3b. Bookable extras (separate vendor so they stay out of the room collections)
const extras = JSON.parse(readFileSync(join(here, 'extras.json'), 'utf8'));
for (const extra of extras) {
  const res = run('product-set', {
    identifier: { handle: extra.handle },
    input: {
      handle: extra.handle,
      title: extra.title,
      descriptionHtml: extra.description,
      productType: 'Extra',
      vendor: 'Raumly Extras',
      tags: extra.tags,
      status: 'ACTIVE',
      productOptions: [{ name: 'Title', values: [{ name: 'Default Title' }] }],
      variants: [{
        optionValues: [{ optionName: 'Title', name: 'Default Title' }],
        price: money(extra.price),
        inventoryPolicy: 'CONTINUE',
        inventoryItem: { requiresShipping: false, tracked: false },
      }],
    },
  }, { mutation: true });
  check(`extra ${extra.handle}`, res.productSet);
  publish(res.productSet.product.id);
  console.log(`✓ extra ${extra.title}`);
}

// 4. Smart collections
const existing = new Map(run('collections').collections.nodes.map((c) => [c.handle, c.id]));
const collections = [
  ['alle-raeume', 'Alle Räume', 'VENDOR', 'Raumly'],
  ['beliebte-raeume', 'Beliebte Räume', 'TAG', 'beliebt'],
  ['meetingraeume', 'Meetingräume', 'TYPE', 'Meetingraum'],
  ['event-locations', 'Event-Locations', 'TYPE', 'Event-Location'],
  ['fotostudios', 'Fotostudios', 'TYPE', 'Fotostudio'],
  ['coworking', 'Coworking', 'TYPE', 'Coworking'],
  ['lofts', 'Lofts', 'TYPE', 'Loft'],
];
for (const [handle, title, column, condition] of collections) {
  if (!existing.has(handle)) {
    const res = run('collection-create', {
      input: { handle, title, ruleSet: { appliedDisjunctively: false, rules: [{ column, relation: 'EQUALS', condition }] } },
    }, { mutation: true });
    check(`collection ${handle}`, res.collectionCreate);
    existing.set(handle, res.collectionCreate.collection.id);
  }
  publish(existing.get(handle));
  console.log(`✓ collection ${title}`);
}

// 5. Navigation menus
const menus = new Map(run('menus').menus.nodes.map((m) => [m.handle, m]));
const link = (handle, title) => ({ title, type: 'COLLECTION', resourceId: existing.get(handle), items: [] });
const menuItems = {
  'main-menu': [link('alle-raeume', 'Alle Räume'), link('meetingraeume', 'Meetingräume'), link('event-locations', 'Event-Locations'), link('fotostudios', 'Fotostudios'), link('coworking', 'Coworking')],
  footer: [link('meetingraeume', 'Meetingräume'), link('event-locations', 'Event-Locations'), link('fotostudios', 'Fotostudios'), { title: 'Suche', type: 'SEARCH', items: [] }],
};
for (const [handle, items] of Object.entries(menuItems)) {
  const menu = menus.get(handle);
  if (!menu) { console.log(`– menu ${handle} not found, skipped`); continue; }
  check(`menu ${handle}`, run('menu-update', { id: menu.id, title: menu.title, handle, items }, { mutation: true }).menuUpdate);
  console.log(`✓ menu ${handle}`);
}

// 6. German storefront language
const enabled = run('locale-enable', {}, { mutation: true }).shopLocaleEnable;
const alreadyEnabled = enabled.userErrors.every((e) => e.field?.includes('locale'));
if (!alreadyEnabled) check('locale enable', enabled);
check('locale publish', run('locale-publish', {}, { mutation: true }).shopLocaleUpdate);
console.log('✓ German language published');

console.log('\nDone. Photos: Unsplash (see data/rooms.json for credits).');
