const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const zlib = require('node:zlib');

const APP_SOURCE = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const PAGE_SOURCE = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const EMBED = 'https://www.google.com/maps/embed?pb=';
const STORAGE_KEY = 'street-view-random-visualizer';
const HTML_NAME = '<img src=x onerror=alert(1)>';

/** Minimal DOM element: text is stored as text, and any markup written to innerHTML is kept to assert on. */
class FakeElement {
    constructor(tagName = 'div') {
        this.tagName = tagName;
        this.children = [];
        this.listeners = {};
        this.innerHTML = '';
        this.value = '';
        this.checked = false;
        this.focused = false;
        this.style = {};
        this.classes = new Set();
        this.classList = {
            add: (...names) => names.forEach(name => this.classes.add(name)),
            remove: (...names) => names.forEach(name => this.classes.delete(name)),
            contains: name => this.classes.has(name),
        };
    }

    get textContent() {
        return this.children.map(child => (typeof child === 'string' ? child : child.textContent)).join('');
    }

    set textContent(text) {
        this.children = [text];
    }

    append(...nodes) {
        this.children.push(...nodes);
    }

    appendChild(node) {
        this.children.push(node);
    }

    replaceChildren(...nodes) {
        this.children = nodes;
    }

    addEventListener(type, listener) {
        this.listeners[type] = listener;
    }

    click() {
        this.listeners.click({ detail: 1 });
    }

    focus() {
        this.focused = true;
    }

    select() {}

    getBoundingClientRect() {}

    scrollIntoView() {}

    cloneNode() {
        const clone = new FakeElement(this.tagName);
        this.classes.forEach(name => clone.classes.add(name));
        return clone;
    }

    replaceWith(node) {
        this.replacement = node;
    }

    descendants() {
        return this.children
            .filter(child => child instanceof FakeElement)
            .flatMap(child => [child, ...child.descendants()]);
    }
}

/** In-memory localStorage that survives as long as the test keeps it, like the browser's does across reloads. */
function fakeStorage(saved) {
    const items = new Map(saved === undefined ? [] : [[STORAGE_KEY, saved]]);
    return {
        items,
        getItem: key => items.get(key) ?? null,
        setItem: (key, value) => items.set(key, String(value)),
        removeItem: key => items.delete(key),
    };
}

function type(elements, list) {
    elements.urls.value = list;
    elements.urls.listeners.input();
}

function toggleAvoidDuplicates(elements, checked) {
    elements['avoid-duplicates-toggle'].checked = checked;
    elements['avoid-duplicates-toggle'].listeners.change({ target: { checked } });
}

/** Loads app.js as the browser does (a classic script) and starts the app on a fake page. */
function startApp({ list = '', random = () => 0, storage = fakeStorage(), confirm = () => true, confetti = () => {}, hash = '', clipboard = [], globals = {} } = {}) {
    const elements = {};
    const math = Object.create(Math, { random: { value: random } });
    const document = {
        addEventListener() {},
        createElement: tagName => new FakeElement(tagName),
        getElementById: id => (elements[id] ??= new FakeElement()),
        querySelectorAll: () => [],
    };
    const windowListeners = {};
    const window = { addEventListener: (type, listener) => { windowListeners[type] = listener; } };
    const location = { origin: 'https://juego.example', pathname: '/', search: '?a=1', hash };
    const history = {
        replaceState(state, title, url) {
            history.url = url;
            location.hash = '';
        },
    };
    const navigator = { clipboard: { writeText: async text => { clipboard.push(text); } } };
    const context = vm.createContext({
        document, window, URL, Math: math, confirm, confetti, setTimeout() {}, location, history, navigator,
        Blob, Response, CompressionStream, DecompressionStream, TextDecoder, atob, btoa, ...globals,
    });
    Object.defineProperty(context, 'localStorage', { get: typeof storage === 'function' ? storage : () => storage });
    const StreetViewApp = vm.runInContext(`${APP_SOURCE}\nStreetViewApp;`, context);

    document.getElementById('formContent').classList.add('collapsed');
    document.getElementById('streetViewFrame').classList.add('hidden');
    const app = new StreetViewApp();
    if (list) document.getElementById('urls').value = list;
    return { app, document, elements, windowListeners, location, history };
}

/** Counts how often each URL is drawn when Math.random sweeps [0, 1) evenly for both picks. */
function drawCounts(list, steps = 12) {
    const picks = [];
    const { app, elements } = startApp({ list, random: () => picks.shift() });
    const counts = {};
    for (let i = 0; i < steps; i++) {
        for (let j = 0; j < steps; j++) {
            picks.push(i / steps, j / steps);
            app.showRandomLocation();
            const url = elements.streetViewFrame.src;
            counts[url] = (counts[url] ?? 0) + 1;
        }
    }
    return counts;
}

test('an empty list asks for locations and opens the settings panel', () => {
    const { elements } = startApp();

    elements.randomButton.click();

    assert.match(elements.placeholder.textContent, /Aún no hay ubicaciones/);
    assert.equal(elements.listMessage.textContent, elements.placeholder.textContent);
    assert.ok(!elements.listMessage.classList.contains('hidden'));
    assert.ok(elements.formContent.classList.contains('expanded'));
    assert.ok(elements.urls.focused);
});

test('the message next to the list goes away once a location is drawn', () => {
    const { elements } = startApp();
    elements.randomButton.click();
    elements.urls.value = `${EMBED}a,Casa`;

    elements.randomButton.click();

    assert.ok(elements.listMessage.classList.contains('hidden'));
});

test('an empty list keeps an already open settings panel open', () => {
    const { elements } = startApp();
    elements.formHeader.click();

    elements.randomButton.click();

    assert.ok(elements.formContent.classList.contains('expanded'));
});

test('a list without valid URLs says so and opens the settings panel', () => {
    const { elements } = startApp({ list: 'https://example.com,Casa' });

    elements.randomButton.click();

    assert.match(elements.placeholder.textContent, /Ninguna línea tiene una URL válida/);
    assert.ok(elements.formContent.classList.contains('expanded'));
});

test('an exhausted list still says every location was explored', () => {
    const { elements } = startApp({ list: `${EMBED}a,Casa` });
    toggleAvoidDuplicates(elements, true);
    elements.randomButton.click();
    elements.showNameButton.click();

    elements.randomButton.click();

    assert.match(elements.placeholder.textContent, /Has explorado todas las ubicaciones/);
    assert.ok(elements.formContent.classList.contains('collapsed'));
});

test('the viewer shows either the location or the message, never both', () => {
    const { elements } = startApp({ list: `${EMBED}a,Casa` });
    const visible = () => ['streetViewFrame', 'placeholder'].filter(id => !elements[id].classList.contains('hidden'));

    elements.randomButton.click();
    const afterDraw = visible();
    elements.urls.value = '';
    elements.randomButton.click();
    const afterEmptyDraw = visible();

    assert.deepEqual(afterDraw, ['streetViewFrame']);
    assert.deepEqual(afterEmptyDraw, ['placeholder']);
});

test('nothing can be revealed after a draw without locations', () => {
    const { elements } = startApp({ list: `${EMBED}a,Casa` });
    elements.randomButton.click();
    elements.urls.value = '';
    elements.randomButton.click();

    elements.showNameButton.click();

    assert.equal(elements.historyList.children.length, 0);
});

test('revealing the same draw twice adds one history entry, linked to its URL', () => {
    const { elements } = startApp({ list: `${EMBED}a,Casa` });
    elements.randomButton.click();

    elements.showNameButton.click();
    elements.showNameButton.click();

    const links = elements.historyList.children.flatMap(item => item.descendants()).filter(node => node.tagName === 'a');
    assert.deepEqual(links.map(link => link.href), [`${EMBED}a`]);
});

test('revisiting a location hides the message next to the list', () => {
    const { elements } = startApp({ list: `${EMBED}a,Casa` });
    elements.randomButton.click();
    elements.showNameButton.click();
    elements.urls.value = '';
    elements.randomButton.click();

    elements.historyList.children[0].descendants().find(node => node.tagName === 'button').click();

    assert.ok(elements.listMessage.classList.contains('hidden'));
});

test('HTML in a name is shown as text when revealed and revisited', () => {
    const { elements } = startApp({ list: `${EMBED}a,${HTML_NAME}` });
    elements.randomButton.click();
    elements.showNameButton.click();
    const [item] = elements.historyList.children;

    item.descendants().find(node => node.tagName === 'button').click();

    const written = [item, ...item.descendants(), ...Object.values(elements)].map(node => node.innerHTML);
    assert.deepEqual(written.filter(html => html !== ''), []);
    assert.ok(item.textContent.includes(`(${HTML_NAME})`));
    assert.equal(elements.selectedRealName.textContent, HTML_NAME);
    assert.ok(elements.selectedUrl.textContent.endsWith(` - ${EMBED}a`));
});

test('"Revisitar" reopens the location of its own entry', () => {
    const { elements } = startApp({ list: `${EMBED}a,Casa` });
    elements.randomButton.click();
    elements.showNameButton.click();
    elements.urls.value = `${EMBED}b,Plaza`;
    elements.randomButton.click();
    elements.showNameButton.click();

    elements.historyList.children[1].descendants().find(node => node.tagName === 'button').click();

    assert.equal(elements.streetViewFrame.src, `${EMBED}a`);
    assert.equal(elements.selectedRealName.textContent, 'Casa');
});

const REJECTED_URLS = [
    'javascript:alert(1)//google.com/maps/embed',
    'data:text/html,google.com/maps/embed',
    'http://www.google.com/maps/embed?pb=a',
    'https://evil.example/google.com/maps/embed',
    'https://evil.example/?u=https://www.google.com/maps/embed',
    'https://www.google.com.evil.example/maps/embed?pb=a',
    'https://www.google.com@evil.example/maps/embed?pb=a',
    '//evil.example/google.com/maps/embed',
    'https://www.google.com:8443/maps/embed?pb=a',
    'https://evilgoogle.com/maps/embed?pb=a',
    'https://www.google.com/maps/embed/../../url?q=https://evil.example',
    'https://www.google.com/maps/embedded',
    'www.google.com/maps/embed?pb=a',
];
for (const url of REJECTED_URLS) {
    test(`rejects ${url}`, () => {
        const { app } = startApp();

        const locations = app.parseLocationData(`${url},Casa\n<iframe src="${url}"></iframe>,Casa`);

        assert.equal(locations.length, 0);
    });
}

const ACCEPTED_LINES = {
    'a www URL': [`${EMBED}!1m18!2sRegi%C3%B3n`, `${EMBED}!1m18!2sRegi%C3%B3n`],
    'a URL without www': ['https://google.com/maps/embed?pb=a', 'https://google.com/maps/embed?pb=a'],
    'a maps.google.com URL': ['https://maps.google.com/maps/embed?pb=a', 'https://maps.google.com/maps/embed?pb=a'],
    'a protocol-relative URL': ['//www.google.com/maps/embed?pb=a', `${EMBED}a`],
    'an Embed API URL': [
        'https://www.google.com/maps/embed/v1/streetview?key=K&pano=P',
        'https://www.google.com/maps/embed/v1/streetview?key=K&pano=P',
    ],
    'a full iframe tag': [
        '<iframe src="https://www.google.com/maps/embed/v1/streetview?key=K&amp;pano=P" width="600"></iframe>',
        'https://www.google.com/maps/embed/v1/streetview?key=K&pano=P',
    ],
};
for (const [label, [input, expectedUrl]] of Object.entries(ACCEPTED_LINES)) {
    test(`accepts ${label}`, () => {
        const { app } = startApp();

        const [location] = app.parseLocationData(`${input}, Plaza, Santiago`);

        assert.equal(location.url, expectedUrl);
        assert.equal(location.name, 'Plaza, Santiago');
    });
}

test('every adjective, noun and emoji can appear in a fantasy name', () => {
    const { app } = startApp();

    const names = Array.from({ length: 5000 }, (_, i) =>
        app.generateConsistentFantasyName(`${EMBED}!4v169!6m8!1m7!1sPano${i}!2m2!1d-33.4!2d-70.6!3f0!4f0!5f0.78`));

    const seen = position => new Set(names.map(name => name.split(' ')[position])).size;
    assert.equal(seen(0), app.fantasyAdjectives.length);
    assert.equal(seen(1), app.fantasyNouns.length);
    assert.equal(seen(2), app.emojis.length);
});

for (const name of ['constructor', '__proto__', 'toString']) {
    test(`a location named "${name}" can be drawn and revealed`, () => {
        const { elements } = startApp({ list: `${EMBED}a,${name}` });

        elements.randomButton.click();
        elements.showNameButton.click();

        assert.equal(elements.streetViewFrame.src, `${EMBED}a`);
        assert.equal(elements.selectedRealName.textContent, name);
    });
}

test('each unnamed location weighs as much as a name', () => {
    const counts = drawCounts(`${EMBED}a,Casa\n${EMBED}b\n${EMBED}c,`);

    assert.deepEqual(counts, { [`${EMBED}a`]: 48, [`${EMBED}b`]: 48, [`${EMBED}c`]: 48 });
});

test('locations that share a name share the weight of that name', () => {
    const counts = drawCounts(`${EMBED}a,Casa\n${EMBED}b,Casa\n${EMBED}c,Plaza`);

    assert.deepEqual(counts, { [`${EMBED}a`]: 36, [`${EMBED}b`]: 36, [`${EMBED}c`]: 72 });
});

test('an unnamed location can be revealed', () => {
    const { elements } = startApp({ list: `${EMBED}a, ` });
    elements.randomButton.click();

    elements.showNameButton.click();

    assert.equal(elements.selectedRealName.textContent, 'Nombre no disponible');
});

test('the list and "Evitar repeticiones" are restored on the next visit', () => {
    const storage = fakeStorage();
    const list = `${EMBED}a,Casa\nlínea a medio escribir\n`;
    const { elements: firstVisit } = startApp({ storage });
    type(firstVisit, list);
    toggleAvoidDuplicates(firstVisit, true);

    const { app, elements } = startApp({ storage });

    assert.equal(elements.urls.value, list);
    assert.equal(elements['avoid-duplicates-toggle'].checked, true);
    assert.equal(app.avoidDuplicates, true);
});

test('an emptied list stays empty on the next visit', () => {
    const storage = fakeStorage();
    const { elements: firstVisit } = startApp({ storage });
    type(firstVisit, `${EMBED}a,Casa`);
    type(firstVisit, '');

    const { elements } = startApp({ storage });
    elements.randomButton.click();

    assert.equal(elements.urls.value, '');
    assert.match(elements.placeholder.textContent, /Aún no hay ubicaciones/);
});

test('drawn locations are not remembered, so every location is available again', () => {
    const storage = fakeStorage();
    const { elements: firstVisit } = startApp({ storage });
    type(firstVisit, `${EMBED}a,Casa`);
    toggleAvoidDuplicates(firstVisit, true);
    firstVisit.randomButton.click();
    firstVisit.showNameButton.click();

    const { elements } = startApp({ storage });
    elements.randomButton.click();

    assert.equal(elements.streetViewFrame.src, `${EMBED}a`);
    assert.equal(elements.historyList.children.length, 0);
});

const UNUSABLE_SETTINGS = [
    '', '{', 'null', '7', '"texto"', '[]', '{}', `${EMBED}a,Casa`,
    '{"list":["a"],"avoidDuplicates":"true"}', '{"list":{"length":1},"avoidDuplicates":1}',
];
for (const saved of UNUSABLE_SETTINGS) {
    test(`falls back to the defaults when the stored value is ${saved || 'empty'}`, () => {
        const { app, elements } = startApp({ storage: fakeStorage(saved) });

        assert.equal(elements.urls.value, '');
        assert.equal(app.avoidDuplicates, false);
        type(elements, `${EMBED}a,Casa`);
        elements.randomButton.click();
        assert.equal(elements.streetViewFrame.src, `${EMBED}a`);
    });
}

test('stored lines get the same validation and escaping as pasted ones', () => {
    const list = `javascript:alert(1)//google.com/maps/embed,Casa\n${EMBED}a,${HTML_NAME}`;
    const { elements } = startApp({ storage: fakeStorage(JSON.stringify({ list })) });

    elements.randomButton.click();
    elements.showNameButton.click();

    const nodes = Object.values(elements).flatMap(node => [node, ...node.descendants()]);
    assert.deepEqual(nodes.filter(node => node.innerHTML !== ''), []);
    assert.equal(elements.streetViewFrame.src, `${EMBED}a`);
    assert.equal(elements.selectedRealName.textContent, HTML_NAME);
});

const BROKEN_STORAGES = {
    disabled: () => { throw new Error('SecurityError'); },
    full: { ...fakeStorage(), setItem() { throw new Error('QuotaExceededError'); } },
};
for (const [label, storage] of Object.entries(BROKEN_STORAGES)) {
    test(`the game works and says nothing was saved when storage is ${label}`, () => {
        const { elements } = startApp({ storage });

        type(elements, `${EMBED}a,Casa`);
        const listMessage = elements.listMessage.textContent;
        elements.listMessage.textContent = '';
        toggleAvoidDuplicates(elements, true);
        elements.randomButton.click();

        assert.match(listMessage, /no pudo guardar/);
        assert.match(elements.listMessage.textContent, /no pudo guardar/);
        assert.equal(elements.streetViewFrame.src, `${EMBED}a`);
        elements.clearSettingsButton.click();
        assert.equal(elements.urls.value, '');
    });
}

const LINES_WITH_KEY = [
    'https://www.google.com/maps/embed/v1/streetview?key=SECRET&pano=P,Casa',
    'https://www.google.com/maps/embed/v1/streetview?pano=P&key=SECRET,Casa',
    'https://www.google.com/maps/embed/v1/streetview?%6Bey=SECRET&pano=P,Casa',
    '<iframe src="https://www.google.com/maps/embed/v1/streetview?pano=P&amp;key=SECRET"></iframe>,Casa',
    'https://www.google.com/maps/embed/v1/streetview?k\tey=SECRET&pano=P,Casa',
    'https://www.google.com/maps/embed/v1/streetview?KEY=SECRET&pano=P,Casa',
    'key=SECRET&pano=P',
    'AIzaSECRET',
];
for (const line of LINES_WITH_KEY) {
    test(`never stores the API key in ${line}`, () => {
        const storage = fakeStorage();
        const { elements } = startApp({ storage });

        type(elements, `${EMBED}a,Casa\n${line}`);

        assert.equal(JSON.parse(storage.items.get(STORAGE_KEY)).list, `${EMBED}a,Casa`);
        assert.match(elements.listMessage.textContent, /no se guardan/);
        assert.ok(!elements.listMessage.classList.contains('hidden'));
        assert.ok(elements.urls.value.includes(line));
    });
}

test('the message about unsaved lines goes away once every line is saved', () => {
    const { elements } = startApp();
    type(elements, LINES_WITH_KEY[0]);

    type(elements, `${EMBED}a,Casa`);

    assert.ok(elements.listMessage.classList.contains('hidden'));
});

test('typing does not rewrite a message that is already shown', () => {
    const { elements } = startApp();
    type(elements, LINES_WITH_KEY[0]);
    const shownText = elements.listMessage.children;

    type(elements, `${LINES_WITH_KEY[0]} grande`);

    assert.equal(elements.listMessage.children, shownText);
});

test('the page has every element the app looks up', () => {
    const ids = [...APP_SOURCE.matchAll(/getElementById\('([^']+)'\)/g)].map(([, id]) => id);

    assert.ok(ids.length > 0);
    assert.deepEqual(ids.filter(id => !PAGE_SOURCE.includes(`id="${id}"`)), []);
});

for (const id of ['urls', 'avoid-duplicates-toggle']) {
    test(`the browser does not refill #${id} over the restored settings`, () => {
        const [tag] = PAGE_SOURCE.match(new RegExp(`<[^>]*id="${id}"[^>]*>`));

        assert.match(tag, /autocomplete="off"/);
    });
}

test('changing the setting in a stale tab keeps the list saved by another tab', () => {
    const storage = fakeStorage();
    const { elements: staleTab } = startApp({ storage });
    type(startApp({ storage }).elements, `${EMBED}b,Plaza`);

    toggleAvoidDuplicates(staleTab, true);

    assert.deepEqual(JSON.parse(storage.items.get(STORAGE_KEY)), { list: `${EMBED}b,Plaza`, avoidDuplicates: true });
});

test('"Borrar lista y ajustes" returns to the defaults and erases what was stored', () => {
    const storage = fakeStorage(JSON.stringify({ list: `${EMBED}a,Casa`, avoidDuplicates: true }));
    const { app, elements } = startApp({ storage });
    type(elements, LINES_WITH_KEY[0]);

    elements.clearSettingsButton.click();

    assert.equal(storage.items.size, 0);
    assert.ok(elements.listMessage.classList.contains('hidden'));
    assert.equal(elements.urls.value, '');
    assert.equal(elements['avoid-duplicates-toggle'].checked, false);
    assert.equal(app.avoidDuplicates, false);
});

for (const key of [STORAGE_KEY, null]) {
    test(`erasing in another tab (event key: ${key}) keeps this one from saving the old list again`, () => {
        const storage = fakeStorage();
        const { app, elements, windowListeners } = startApp({ storage });
        type(elements, `${EMBED}a,Casa\n${LINES_WITH_KEY[0]}`);
        toggleAvoidDuplicates(elements, true);
        storage.items.clear();

        windowListeners.storage({ key, newValue: null });

        assert.equal(elements.urls.value, LINES_WITH_KEY[0]);
        assert.equal(app.avoidDuplicates, false);
        assert.equal(elements['avoid-duplicates-toggle'].checked, false);
        assert.match(elements.listMessage.textContent, /se borraron desde otra pestaña/);
        assert.ok(elements.formContent.classList.contains('expanded'));
        type(elements, `${elements.urls.value}\n${EMBED}b,Plaza`);
        assert.equal(JSON.parse(storage.items.get(STORAGE_KEY)).list, `${EMBED}b,Plaza`);
    });
}

test('erasing in another tab keeps the list this tab could not save', () => {
    const storage = fakeStorage();
    const { elements, windowListeners } = startApp({ storage });
    type(elements, `${EMBED}a,Casa`);
    storage.setItem = () => { throw new Error('QuotaExceededError'); };
    const unsavedList = `${EMBED}a,Casa\n${EMBED}b,Plaza`;
    type(elements, unsavedList);
    storage.items.clear();

    windowListeners.storage({ key: STORAGE_KEY, newValue: null });

    assert.equal(elements.urls.value, unsavedList);
    assert.match(elements.listMessage.textContent, /no pudo guardar/);
});

const UNRELATED_STORAGE_EVENTS = {
    'another tab saves its list': { key: STORAGE_KEY, newValue: '{"list":""}' },
    'another key is erased': { key: 'other', newValue: null },
};
for (const [label, event] of Object.entries(UNRELATED_STORAGE_EVENTS)) {
    test(`the text in this tab stays when ${label}`, () => {
        const { elements, windowListeners } = startApp();
        type(elements, `${EMBED}a,Casa`);

        windowListeners.storage(event);

        assert.equal(elements.urls.value, `${EMBED}a,Casa`);
    });
}

test('"Borrar lista y ajustes" changes nothing unless confirmed', () => {
    const saved = JSON.stringify({ list: `${EMBED}a,Casa`, avoidDuplicates: true });
    const storage = fakeStorage(saved);
    const { elements } = startApp({ storage, confirm: () => false });

    elements.clearSettingsButton.click();

    assert.equal(storage.items.get(STORAGE_KEY), saved);
    assert.equal(elements.urls.value, `${EMBED}a,Casa`);
});

/** Repeatable Math.random (mulberry32), so a failing seed can be run again. */
function seededRandom(seed) {
    let state = seed;
    return () => {
        state = (state + 0x6D2B79F5) | 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}

const SEEDS = Array.from({ length: 50 }, (_, seed) => seed);
const PLACES = ['Faro Lunar', 'Puerto Nube', 'Villa Trueno', 'Cerro Botón', 'Playa Tornillo', 'Valle Sopa'];
const listOf = names => names.map((name, i) => `${EMBED}place${i},${name}`).join('\n');
const submit = form => form.listeners.submit({ preventDefault() {} });
const isHidden = element => element.classList.contains('hidden');

function startGame({ list = listOf(PLACES), players = 'Ana, Beto', rounds = 3, seed = 1, avoidDuplicates = false, ...options } = {}) {
    const page = startApp({ list, random: seededRandom(seed), ...options });
    if (avoidDuplicates) toggleAvoidDuplicates(page.elements, true);
    page.elements.playersInput.value = players;
    page.elements.roundsInput.value = String(rounds);
    submit(page.elements.gameSetupForm);
    return page;
}

const optionTexts = elements => elements.guessOptions.children.map(option => option.textContent);
const scoreRows = elements => elements.scoreRows.children.map(row => row.children.map(cell => cell.textContent));

/** Answers for the player in turn, right or wrong. */
function guess({ app, elements }, isRight) {
    const { answer } = app.getCurrentRound();
    const position = optionTexts(elements).findIndex(name => (name === answer) === isRight);
    elements.guessOptions.children[position].children[0].checked = true;
    submit(elements.guessForm);
}

test('each round offers four different names, with the answer once and in any position', () => {
    const answerPositions = new Set();
    for (const seed of SEEDS) {
        const { app, elements } = startGame({ seed });
        const options = optionTexts(elements);
        const shownUrl = app.elements.streetViewFrame.src;
        const expected = PLACES[Number(shownUrl.at(-1))];

        assert.equal(options.length, 4, `seed ${seed}`);
        assert.equal(new Set(options).size, 4, `seed ${seed}`);
        assert.equal(options.filter(name => name === expected).length, 1, `seed ${seed}`);
        answerPositions.add(options.indexOf(expected));
    }
    assert.equal(answerPositions.size, 4);
});

test('names that look the same are one option, and a URL with two names keeps the first', () => {
    const list = [
        `${EMBED}a,Faro Lunar`, `${EMBED}b,faro  lunar`, `${EMBED}c,Faro\u200b Lunar`, `${EMBED}a,Otro Nombre`,
        `${EMBED}d,Puerto Nube`, `${EMBED}e`, `${EMBED}f,\u200b`, `${EMBED}g,\u3164`, `${EMBED}h,Faro\u034f Lunar\ufe0f`,
        'https://google.com/maps/embed?pb=%64,Otro Nombre',
    ].join('\n');
    for (const seed of SEEDS) {
        const { app, elements } = startGame({ list, seed, rounds: 10 });

        assert.deepEqual(optionTexts(elements).sort(), ['Faro Lunar', 'Puerto Nube'], `seed ${seed}`);
        assert.equal(app.game.totalRounds, 4);
    }
});

for (const count of [2, 3]) {
    test(`a list with ${count} names offers ${count} options`, () => {
        const { elements } = startGame({ list: listOf(PLACES.slice(0, count)) });

        assert.deepEqual(optionTexts(elements).sort(), PLACES.slice(0, count).sort());
    });
}

test('a list with one name starts no game and can still be played without a score', () => {
    const { app, elements } = startGame({ list: `${EMBED}a,Casa\n${EMBED}b,Casa` });
    const message = elements.gameSetupMessage.textContent;

    elements.randomButton.click();
    elements.showNameButton.click();

    assert.match(message, /al menos dos nombres distintos/);
    assert.equal(app.game, null);
    assert.equal(elements.selectedRealName.textContent, 'Casa');
});

test('an empty list asks for locations when starting a game', () => {
    const { app, elements } = startGame({ list: '' });

    assert.equal(app.game, null);
    assert.match(elements.listMessage.textContent, /Aún no hay ubicaciones/);
});

test('players whose names look the same cannot start a game', () => {
    const { app, elements } = startGame({ players: 'Ana, ana\u200b' });

    assert.equal(app.game, null);
    assert.match(elements.gameSetupMessage.textContent, /mismo nombre/);
});

test('nothing on the page gives the answer away before the last player picks', () => {
    for (const seed of SEEDS) {
        const page = startGame({ seed, rounds: 2 });
        const { app, document, elements } = page;
        const assertNoClues = () => {
            const { answer } = app.getCurrentRound();
            const url = app.elements.streetViewFrame.src;
            const visible = Object.entries(elements).filter(([id]) => !['urls', 'historyList', 'scoreRows'].includes(id));
            const texts = visible.map(([, element]) => element.textContent);

            assert.ok(!texts.some(text => text.includes(url)), `seed ${seed}`);
            assert.ok(!texts.some(text => text.includes(app.currentLocationFantasyName)), `seed ${seed}`);
            assert.deepEqual(visible.filter(([, element]) => element.textContent.includes(answer)).map(([id]) => id),
                ['guessOptions'], `seed ${seed}`);
            const hiddenIds = ['urlDisplayContainer', 'historySection', 'nameDisplay', 'showNameButton', 'inputFormContainer', 'scoreTable'];
            assert.deepEqual(hiddenIds.filter(id => !isHidden(elements[id])), [], `seed ${seed}`);
            assert.deepEqual(['gamePanel', 'guessForm'].filter(id => isHidden(elements[id])), []);
            assert.ok(isHidden(elements.nextRoundButton));
            assert.ok(app.elements.streetViewFrame.classList.contains('zoomed-view'));
            assert.ok(!app.elements.streetViewFrame.classList.contains('unzoomed-view'));
            assert.equal(app.elements.streetViewFrame.title, undefined);
            assert.equal(document.title, undefined);
            const attributes = elements.guessOptions.children.map(option => JSON.stringify(
                [option, ...option.descendants()].map(node => ({ ...node, children: null, classes: [...node.classes] }))));
            assert.equal(new Set(attributes).size, 1, `seed ${seed}`);
        };

        assertNoClues();
        guess(page, false);
        assertNoClues();
        guess(page, true);
        elements.nextRoundButton.click();
        assertNoClues();
    }
});

test('the answer, the URL and the history appear after the last pick', () => {
    const page = startGame();
    const { app, elements } = page;
    const { answer } = app.getCurrentRound();
    guess(page, true);

    guess(page, false);

    assert.ok(elements.gameHeading.textContent.endsWith(`la respuesta es ${answer}`));
    assert.ok(elements.selectedUrl.textContent.endsWith(app.elements.streetViewFrame.src));
    assert.deepEqual(['urlDisplayContainer', 'historySection', 'scoreTable', 'nextRoundButton'].filter(id => isHidden(elements[id])), []);
    assert.ok(isHidden(elements.guessForm));
    assert.deepEqual(scoreRows(elements).map(([player, , points]) => [player, points]), [['Ana', '1'], ['Beto', '0']]);
});

test('a whole game rotates who starts, repeats no place and ends with the results', () => {
    for (const seed of SEEDS) {
        const page = startGame({ seed, rounds: 3 });
        const { app, elements } = page;
        const urls = [];
        const starters = [];
        for (let round = 0; round < 3; round++) {
            urls.push(app.elements.streetViewFrame.src);
            starters.push(app.getCurrentPlayer());
            for (let turn = 0; turn < 2; turn++) guess(page, app.getCurrentPlayer() === 'Beto' || round === 0);
            elements.nextRoundButton.click();
        }

        assert.deepEqual(starters, ['Ana', 'Beto', 'Ana']);
        assert.equal(new Set(urls).size, 3, `seed ${seed}`);
        assert.equal(elements.gameHeading.textContent, 'Ganó Beto');
        assert.deepEqual(scoreRows(elements), [['1', 'Beto', '3'], ['2', 'Ana', '1']]);
    }
});

test('a tie shares the first place', () => {
    const page = startGame({ rounds: 1, players: 'Ana, Beto, Caro' });
    guess(page, true);
    guess(page, false);
    guess(page, true);

    page.elements.nextRoundButton.click();

    assert.equal(page.elements.gameHeading.textContent, 'Empate: Ana, Caro');
    assert.deepEqual(scoreRows(page.elements), [['1', 'Ana', '1'], ['1', 'Caro', '1'], ['3', 'Beto', '0']]);
});

test('confirming twice counts once and does not pick for the next player', () => {
    const page = startGame({ rounds: 1 });
    const { app, elements } = page;
    guess(page, true);

    submit(elements.guessForm);

    assert.equal(app.getCurrentRound().guesses.size, 1);
    guess(page, true);
    submit(elements.guessForm);
    assert.deepEqual(scoreRows(elements).map(row => row[2]), ['1', '1']);
});

test('the second click of a double click does not skip the answer', () => {
    const page = startGame({ players: '' });
    guess(page, true);

    page.elements.nextRoundButton.listeners.click({ detail: 2 });

    assert.equal(page.app.game.rounds.length, 1);
});

test('going back to an earlier place changes no score and keeps the next round working', () => {
    const page = startGame({ players: 'Ana', rounds: 2 });
    const { app, elements } = page;
    const firstUrl = app.elements.streetViewFrame.src;
    guess(page, true);

    elements.historyList.children[0].descendants().find(node => node.tagName === 'button').click();
    submit(elements.guessForm);
    elements.showNameButton.click();
    elements.nextRoundButton.click();

    assert.equal(app.getScore('Ana'), 1);
    assert.equal(elements.historyList.children.length, 1);
    assert.notEqual(app.elements.streetViewFrame.src, firstUrl);
    assert.ok(isHidden(elements.urlDisplayContainer));
});

test('a list with fewer places than rounds shortens the game and says so', () => {
    const { app, elements } = startGame({ rounds: 50 });

    assert.equal(app.game.totalRounds, 5);
    assert.match(elements.gameDetail.textContent, /alcanza para 5 rondas/);
});

test('every round offers all the names that can still be the answer, up to four', () => {
    const wrongNames = new Set();
    for (const seed of SEEDS) {
        const page = startGame({ seed, rounds: 5, players: 'Ana' });
        const { app, elements } = page;
        const revealed = [];
        for (let round = 0; round < 5; round++) {
            const { answer } = app.getCurrentRound();
            const possible = optionTexts(elements).filter(name => !revealed.includes(name));
            assert.equal(possible.length, Math.min(4, PLACES.length - round), `seed ${seed}`);
            possible.filter(name => name !== answer).forEach(name => wrongNames.add(name));
            revealed.push(answer);
            guess(page, true);
            elements.nextRoundButton.click();
        }
    }
    assert.equal(wrongNames.size, PLACES.length);
});

test('each round uses a new iframe, so the Back button cannot change the place', () => {
    const page = startGame({ players: 'Ana' });
    const frame = page.app.elements.streetViewFrame;
    guess(page, true);

    page.elements.nextRoundButton.click();

    assert.notEqual(page.app.elements.streetViewFrame, frame);
    assert.equal(frame.replacement, page.app.elements.streetViewFrame);
});

test('the reveal is complete when the confetti script did not load', () => {
    const page = startGame({ players: 'Ana', confetti: undefined });

    guess(page, true);

    assert.equal(page.elements.historyList.children.length, 1);
    assert.ok(page.app.elements.streetViewFrame.classList.contains('unzoomed-view'));
});

test('hidden elements stay hidden when Tailwind does not load', () => {
    const styles = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

    assert.match(styles, /^\.hidden \{\s*display: none;/m);
});

test('starting again during a game does not restart it', () => {
    const { app, elements } = startGame();
    const { game } = app;

    submit(elements.gameSetupForm);

    assert.equal(app.game, game);
});

test('"Evitar repeticiones" leaves out the places already revealed', () => {
    const { app, elements } = startApp({ list: listOf(PLACES), random: seededRandom(1) });
    toggleAvoidDuplicates(elements, true);
    elements.randomButton.click();
    elements.showNameButton.click();
    const revealedUrl = elements.streetViewFrame.src;

    submit(elements.gameSetupForm);

    assert.equal(app.game.remaining.length, 4);
    assert.ok(![app.elements.streetViewFrame.src, ...app.game.remaining.map(loc => loc.url)].includes(revealedUrl));
});

test('ending early drops the unanswered round without revealing it', () => {
    const page = startGame();
    const { app, elements } = page;
    guess(page, true);
    guess(page, false);
    elements.nextRoundButton.click();
    guess(page, true);

    elements.endGameButton.click();

    assert.deepEqual(scoreRows(elements), [['1', 'Ana', '1'], ['2', 'Beto', '0']]);
    assert.ok(isHidden(app.elements.streetViewFrame));
    elements.nextRoundButton.click();
    elements.showNameButton.click();
    assert.equal(elements.historyList.children.length, 1);
});

test('closing the results returns to the mode without a score', () => {
    const page = startGame({ players: 'Ana', rounds: 1 });
    const { app, elements } = page;
    guess(page, true);
    elements.nextRoundButton.click();

    elements.nextRoundButton.click();

    assert.equal(app.game, null);
    assert.ok(isHidden(elements.gamePanel));
    assert.deepEqual(['inputFormContainer', 'gameSetup', 'showNameButton', 'historySection'].filter(id => isHidden(elements[id])), []);
    elements.randomButton.click();
    assert.ok(!isHidden(elements.urlDisplayContainer));
});

test('HTML in the names of places and players is shown as text during a game', () => {
    const page = startGame({ list: `${EMBED}a,${HTML_NAME}\n${EMBED}b,<b>Casa</b>`, players: HTML_NAME, rounds: 1 });
    const { elements } = page;
    const options = optionTexts(elements);
    guess(page, true);
    elements.nextRoundButton.click();

    const nodes = Object.values(elements).flatMap(node => [node, ...node.descendants()]);
    assert.deepEqual(nodes.filter(node => node.innerHTML !== ''), []);
    assert.deepEqual(options.sort(), ['<b>Casa</b>', HTML_NAME]);
    assert.equal(scoreRows(elements)[0][1], HTML_NAME);
});

test('a game is not stored, so a reload starts without one', () => {
    const storage = fakeStorage();
    const page = startGame({ storage });
    guess(page, true);

    const { app } = startApp({ storage });

    assert.equal(storage.items.size, 0);
    assert.equal(app.game, null);
    assert.match(PAGE_SOURCE, /La partida no se guarda/);
});

const SHARE_PREFIX = '#lista=';
const linkTo = text => SHARE_PREFIX + zlib.deflateSync(text).toString('base64url');
const visibleText = elements => Object.values(elements).map(element => element.textContent).join(' ');

/** Waits until the page answers a click on "Copiar enlace", and returns the copied link. */
async function share(page, clipboard) {
    await page.app.shareList();
    return clipboard.at(-1);
}

/** Opens a link in a tab where the game is already open, and waits until it was read. */
async function openLink(page, hash) {
    page.location.hash = hash;
    await page.app.openSharedLink();
}

test('a shared list arrives the same, with accents and emoji, and does not start by itself', async () => {
    const clipboard = [];
    const list = `${EMBED}a,Café Ñandú 🏔️, zona «norte»\n${EMBED}b\n${EMBED}c,👩‍🚀 日本 e\u0301`;
    const link = await share(startApp({ list, clipboard }), clipboard);
    const storage = fakeStorage();
    const friend = startApp({ storage });

    await openLink(friend, new URL(link).hash);

    assert.equal(friend.elements.urls.value, list);
    assert.equal(JSON.parse(storage.items.get(STORAGE_KEY)).list, list);
    assert.match(friend.elements.sharedListDetail.textContent, /Ubicaciones: 3/);
    assert.equal(friend.elements.streetViewFrame.src, undefined);
    assert.equal(friend.app.game, null);
    assert.ok(friend.elements.formContent.classList.contains('collapsed'));
    friend.elements.randomButton.click();
    assert.equal(friend.elements.streetViewFrame.src, `${EMBED}a`);
});

test('a link is read on load and when pasted into an open tab, and leaves the address bar at once', () => {
    const { history, windowListeners, location } = startApp({ hash: linkTo(`${EMBED}a,Casa`) });
    const urlAfterLoad = history.url;
    history.url = undefined;
    location.hash = linkTo(`${EMBED}b,Plaza`);

    windowListeners.hashchange();

    assert.equal(urlAfterLoad, '/?a=1');
    assert.equal(history.url, '/?a=1');
});

test('another fragment is left alone', async () => {
    const page = startApp();

    await openLink(page, '#otra-cosa');

    assert.equal(page.history.url, undefined);
    assert.equal(page.elements.sharedListHeading.textContent, '');
});

for (const line of LINES_WITH_KEY.concat(`${EMBED}b,Plaza key=SECRET`, `${EMBED}b,Plaza, key = SECRET`, `${EMBED}b,Plaza api_key%3DSECRET`)) {
    test(`never shares the API key in ${line}`, async () => {
        const clipboard = [];
        const page = startApp({ list: `${EMBED}a,Casa\n${line}`, clipboard });

        const link = await share(page, clipboard);

        const payload = Buffer.from(link.split(SHARE_PREFIX)[1], 'base64url');
        assert.equal(zlib.inflateSync(payload).toString(), `${EMBED}a,Casa`);
        assert.match(page.elements.shareMessage.textContent, /no se comparten: 1 con una clave de API/);
    });
}

test('lines without a valid URL are not shared, and the page says so', async () => {
    const clipboard = [];
    const page = startApp({ list: `nota privada\n${EMBED}a,Casa`, clipboard });

    const link = await share(page, clipboard);

    assert.equal(link, `https://juego.example/${linkTo(`${EMBED}a,Casa`)}`);
    assert.match(page.elements.shareMessage.textContent, /no se comparten: 1 sin una URL válida/);
});

test('copying changes neither the list, nor what is stored, nor the history', async () => {
    const list = ` ${EMBED}a , Casa\n\nnota\n${LINES_WITH_KEY[0]}`;
    const storage = fakeStorage(JSON.stringify({ list: 'otra', avoidDuplicates: true }));
    const page = startApp({ list, storage });
    const before = storage.items.get(STORAGE_KEY);
    page.elements.randomButton.click();
    page.elements.showNameButton.click();

    await share(page, []);

    assert.equal(page.elements.urls.value, list);
    assert.equal(storage.items.get(STORAGE_KEY), before);
    assert.equal(page.elements.historyList.children.length, 1);
});

test('when copying is not allowed, the link is shown to copy by hand', async () => {
    const page = startApp({ list: `${EMBED}a,Casa`, globals: { navigator: {} } });

    await share(page, []);

    assert.equal(page.elements.shareLink.value, `https://juego.example/${linkTo(`${EMBED}a,Casa`)}`);
    assert.ok(!isHidden(page.elements.shareLinkField));
    assert.match(page.elements.shareMessage.textContent, /no permitió copiar/);
    type(page.elements, `${EMBED}b,Plaza`);
    assert.ok(isHidden(page.elements.shareLinkField));
    assert.equal(page.elements.shareMessage.textContent, '');
});

const randomId = seededRandom(7);
const LONG_LISTS = {
    'too long for a message': Array.from({ length: 200 }, (_, i) => `${EMBED}${randomId()}${randomId()},Lugar ${i}`),
    'short once compressed but larger than a link can open': Array(3000).fill(`${EMBED}a,Casa`),
};
for (const [label, lines] of Object.entries(LONG_LISTS)) {
    test(`a list that is ${label} is refused with the reason`, async () => {
        const clipboard = [];
        const page = startApp({ list: lines.join('\n'), clipboard });

        await share(page, clipboard);

        assert.deepEqual(clipboard, []);
        assert.match(page.elements.shareMessage.textContent, /demasiado larga.*2000 caracteres, porque algunas apps/);
    });
}

test('an empty list has nothing to share', async () => {
    const clipboard = [];
    const page = startApp({ clipboard });

    await share(page, clipboard);

    assert.deepEqual(clipboard, []);
    assert.match(page.elements.shareMessage.textContent, /No hay ubicaciones para compartir/);
});

for (const [button, expectedList] of [['dismissSharedListButton', `${EMBED}a,Casa`], ['loadSharedListButton', `${EMBED}b,Plaza`]]) {
    test(`a saved list is only replaced on request (${button})`, async () => {
        const storage = fakeStorage(JSON.stringify({ list: `${EMBED}a,Casa` }));
        const page = startApp({ storage });
        await openLink(page, linkTo(`${EMBED}b,Plaza`));
        const listBeforeAnswer = page.elements.urls.value;

        page.elements[button].click();

        assert.equal(listBeforeAnswer, `${EMBED}a,Casa`);
        assert.equal(page.elements.urls.value, expectedList);
        assert.equal(JSON.parse(storage.items.get(STORAGE_KEY)).list, expectedList);
    });
}

test('a list saved by another tab is not replaced without asking', async () => {
    const storage = fakeStorage();
    const page = startApp({ storage });
    type(startApp({ storage }).elements, `${EMBED}a,Casa`);

    await openLink(page, linkTo(`${EMBED}b,Plaza`));

    assert.equal(JSON.parse(storage.items.get(STORAGE_KEY)).list, `${EMBED}a,Casa`);
    assert.ok(!isHidden(page.elements.loadSharedListButton));
});

test('a failed link cancels the previous offer', async () => {
    const page = startApp({ list: `${EMBED}a,Casa` });
    await openLink(page, linkTo(`${EMBED}b,Plaza`));
    await openLink(page, `${SHARE_PREFIX}x`);

    page.elements.loadSharedListButton.click();

    assert.equal(page.elements.urls.value, `${EMBED}a,Casa`);
    assert.ok(isHidden(page.elements.loadSharedListButton));
});

const WHOLE_LINK = linkTo(`${EMBED}a,Casa\n${EMBED}b,Plaza`);
const HOSTILE_LINKS = {
    'empty': [SHARE_PREFIX, /incompleto o dañado/],
    'not base64': [`${SHARE_PREFIX}<script>alert(1)</script>`, /incompleto o dañado/],
    'cut short': [WHOLE_LINK.slice(0, -6), /incompleto o dañado/],
    'altered': [WHOLE_LINK.slice(0, -3) + 'AAA', /incompleto o dañado/],
    'followed by other text': [`${WHOLE_LINK}abcd`, /incompleto o dañado/],
    'not UTF-8': [linkTo(Buffer.from([0x68, 0xff, 0xfe])), /incompleto o dañado/],
    'huge': [SHARE_PREFIX + 'A'.repeat(5_000_000), /más datos/],
    'a decompression bomb': [linkTo(`${EMBED}a,${'a'.repeat(1_000_000)}`), /más datos/],
    'without locations': [linkTo('hola'), /ninguna ubicación válida/],
    'pointing to other sites': [linkTo(REJECTED_URLS.join(',Casa\n')), /ninguna ubicación válida/],
    'carrying an API key': [linkTo(LINES_WITH_KEY.join('\n')), /ninguna ubicación válida/],
};
for (const [label, [hash, reason]] of Object.entries(HOSTILE_LINKS)) {
    test(`a link that is ${label} changes nothing and says why`, async () => {
        const saved = JSON.stringify({ list: `${EMBED}a,Casa`, avoidDuplicates: true });
        const storage = fakeStorage(saved);
        const page = startApp({ storage });

        await openLink(page, hash);

        assert.match(page.elements.sharedListDetail.textContent, reason);
        assert.equal(page.elements.urls.value, `${EMBED}a,Casa`);
        assert.equal(storage.items.get(STORAGE_KEY), saved);
        assert.equal(page.location.hash, '');
    });
}

test('shared lines get the same validation and escaping as pasted ones', async () => {
    const page = startApp();
    await openLink(page, linkTo(`javascript:alert(1)//google.com/maps/embed,Casa\n${EMBED}a,${HTML_NAME}\rhttps://evil.example,Plaza`));

    page.elements.randomButton.click();
    page.elements.showNameButton.click();

    const nodes = Object.values(page.elements).flatMap(node => [node, ...node.descendants()]);
    assert.deepEqual(nodes.filter(node => node.innerHTML !== ''), []);
    assert.equal(page.elements.urls.value, `${EMBED}a,${HTML_NAME}`);
    assert.equal(page.elements.selectedRealName.textContent, HTML_NAME);
});

test('without the compression API, both sides get an explanation', async () => {
    const globals = { CompressionStream: undefined, DecompressionStream: undefined };
    const page = startApp({ list: `${EMBED}a,Casa`, globals });

    await share(page, []);
    await openLink(page, WHOLE_LINK);

    assert.match(page.elements.shareMessage.textContent, /no puede crear el enlace/);
    assert.match(page.elements.sharedListDetail.textContent, /no puede leer enlaces/);
    assert.equal(page.elements.urls.value, `${EMBED}a,Casa`);
});

test('a link opened during a game leaves the game and its answers as they were', async () => {
    const page = startGame();
    const { app, elements } = page;
    const [round] = app.game.rounds;
    const src = app.elements.streetViewFrame.src;

    await openLink(page, linkTo(`${EMBED}z,Isla Secreta`));
    elements.loadSharedListButton.click();

    assert.equal(app.game.rounds[0], round);
    assert.equal(app.elements.streetViewFrame.src, src);
    assert.ok(isHidden(elements.shareSetup));
    assert.ok(!visibleText(elements).includes('Isla Secreta'));
    assert.match(elements.sharedListDetail.textContent, /sigue con la lista anterior/);
});

test('a link opened on the results screen says to close them, and sharing comes back after the game', async () => {
    const page = startGame({ players: 'Ana', rounds: 1 });
    const { elements } = page;
    guess(page, true);
    elements.nextRoundButton.click();

    await openLink(page, linkTo(`${EMBED}z,Isla Secreta`));
    elements.loadSharedListButton.click();
    const detail = elements.sharedListDetail.textContent;
    elements.nextRoundButton.click();

    assert.match(detail, /cierra los resultados/);
    assert.ok(!/Mostrar Ubicación Aleatoria/.test(detail));
    assert.ok(!isHidden(elements.shareSetup));
});

test('replacing or erasing the list removes the link to the old one', async () => {
    const page = startApp({ list: `${EMBED}a,Casa`, globals: { navigator: {} } });
    const { elements } = page;

    await share(page, []);
    await openLink(page, linkTo(`${EMBED}b,Plaza`));
    elements.loadSharedListButton.click();
    const linkAfterReplacing = elements.shareLink.value;
    await share(page, []);
    elements.clearSettingsButton.click();

    assert.equal(linkAfterReplacing, '');
    assert.equal(elements.shareLink.value, '');
    assert.ok(isHidden(elements.shareLinkField));
});

test('a list that could not be saved still loads, and the page says so', async () => {
    const page = startApp({ storage: BROKEN_STORAGES.full });

    await openLink(page, WHOLE_LINK);

    assert.equal(page.elements.urls.value, `${EMBED}a,Casa\n${EMBED}b,Plaza`);
    assert.match(page.elements.sharedListDetail.textContent, /no pudo guardarla/);
});

test('a shared list that could not be saved stays when another tab erases, as it has no other copy', async () => {
    const { app, elements, windowListeners, location } = startApp({ storage: BROKEN_STORAGES.full });
    await openLink({ app, location }, WHOLE_LINK);

    windowListeners.storage({ key: STORAGE_KEY, newValue: null });

    assert.equal(elements.urls.value, `${EMBED}a,Casa\n${EMBED}b,Plaza`);
});

test('a shared list that was saved is erased from another tab, even if the list it replaced was not saved', async () => {
    const storage = fakeStorage();
    const { setItem } = storage;
    const page = startApp({ storage });
    storage.setItem = () => { throw new Error('QuotaExceededError'); };
    type(page.elements, `${EMBED}c,Puerto`);
    storage.setItem = setItem;
    await openLink(page, WHOLE_LINK);
    page.elements.loadSharedListButton.click();

    page.windowListeners.storage({ key: STORAGE_KEY, newValue: null });

    assert.equal(page.elements.urls.value, '');
});

test('the page warns that anyone with the link can read the list', () => {
    assert.match(PAGE_SOURCE, /Cualquier persona que tenga el enlace puede leer los nombres y los lugares/);
});

test('a name that ends in "key" is not taken for an API key', async () => {
    const page = startApp({ list: `${EMBED}a,Monkey = Mono` });

    await share(page, []);

    assert.match(page.elements.shareMessage.textContent, /Ubicaciones incluidas: 1\.$/);
});

test('loading a shared list closes the settings panel, because the names are the answers', async () => {
    const page = startApp();
    page.elements.randomButton.click();

    await openLink(page, WHOLE_LINK);

    assert.ok(page.elements.formContent.classList.contains('collapsed'));
    assert.match(page.elements.placeholder.textContent, /aparecerá aquí/);
    assert.ok(isHidden(page.elements.listMessage));
});

test('opening your own link asks nothing, even if the list was written with spaces', async () => {
    const page = startApp({ list: `${EMBED}a, Casa\n\n${EMBED}b , Plaza` });

    await openLink(page, WHOLE_LINK);

    assert.equal(page.elements.sharedListHeading.textContent, 'Lista cargada');
});

test('a list with lines that a link leaves out is not replaced without asking', async () => {
    const list = `${EMBED}a,Casa\n${EMBED}b,Plaza\nnota`;
    const page = startApp({ list });

    await openLink(page, WHOLE_LINK);

    assert.equal(page.elements.urls.value, list);
    assert.ok(!isHidden(page.elements.loadSharedListButton));
});

test('the second click of a double click neither closes the result nor reaches what moved under it', async () => {
    const page = startApp({ list: `${EMBED}a,Casa` });
    await openLink(page, linkTo(`${EMBED}b,Plaza`));
    page.elements.loadSharedListButton.click();
    page.elements.dismissSharedListButton.listeners.click({ detail: 2 });
    const wasOpen = !isHidden(page.elements.sharedList);
    const blocked = [];

    page.elements.dismissSharedListButton.click();
    for (const detail of [1, 2]) {
        page.windowListeners.click({ detail, preventDefault() {}, stopPropagation: () => blocked.push(detail) });
    }

    assert.ok(wasOpen);
    assert.deepEqual(blocked, [2]);
});

test('a list erased from another tab during a game is explained when the game closes', () => {
    const page = startGame({ players: 'Ana', rounds: 2 });
    const { elements, windowListeners } = page;
    windowListeners.storage({ key: STORAGE_KEY, newValue: null });

    for (let round = 0; round < 2; round++) {
        guess(page, true);
        elements.nextRoundButton.click();
    }
    elements.nextRoundButton.click();

    assert.equal(elements.urls.value, '');
    assert.ok(!isHidden(elements.inputFormContainer));
    assert.ok(!isHidden(elements.listMessage));
    assert.match(elements.listMessage.textContent, /desde otra pestaña/);
});

test('a game does not start when "Evitar repeticiones" leaves a single possible answer', () => {
    const { app, elements } = startApp({ list: listOf(PLACES.slice(0, 2)), random: seededRandom(1) });
    toggleAvoidDuplicates(elements, true);
    elements.randomButton.click();
    elements.showNameButton.click();

    submit(elements.gameSetupForm);

    assert.equal(app.game, null);
    assert.match(elements.gameSetupMessage.textContent, /menos de dos nombres distintos por revelar/);
});

test('the warning about a list that could not be saved is still there after a game', () => {
    const storage = { ...fakeStorage(), setItem() { throw new Error('QuotaExceededError'); } };
    const page = startApp({ list: listOf(PLACES), random: seededRandom(1), storage });
    const { elements } = page;
    elements.urls.listeners.input();
    elements.roundsInput.value = '1';
    submit(elements.gameSetupForm);
    guess(page, true);

    elements.nextRoundButton.click();
    elements.nextRoundButton.click();

    assert.ok(!isHidden(elements.listMessage));
    assert.match(elements.listMessage.textContent, /no pudo guardar/);
});
