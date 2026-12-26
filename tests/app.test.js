const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const APP_SOURCE = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const EMBED = 'https://www.google.com/maps/embed?pb=';
const HTML_NAME = '<img src=x onerror=alert(1)>';

/** Minimal DOM element: text is stored as text, and any markup written to innerHTML is kept to assert on. */
class FakeElement {
    constructor(tagName = 'div') {
        this.tagName = tagName;
        this.children = [];
        this.listeners = {};
        this.innerHTML = '';
        this.value = '';
        this.focused = false;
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
        this.listeners.click();
    }

    focus() {
        this.focused = true;
    }

    descendants() {
        return this.children
            .filter(child => child instanceof FakeElement)
            .flatMap(child => [child, ...child.descendants()]);
    }
}

/** Loads app.js as the browser does (a classic script) and starts the app on a fake page. */
function startApp({ list = '', random = () => 0 } = {}) {
    const elements = {};
    const math = Object.create(Math, { random: { value: random } });
    const document = {
        addEventListener() {},
        createElement: tagName => new FakeElement(tagName),
        getElementById: id => (elements[id] ??= new FakeElement()),
        querySelectorAll: () => [],
    };
    const context = vm.createContext({ document, URL, Math: math, confetti() {}, setTimeout() {} });
    const StreetViewApp = vm.runInContext(`${APP_SOURCE}\nStreetViewApp;`, context);

    document.getElementById('formContent').classList.add('collapsed');
    document.getElementById('streetViewFrame').classList.add('hidden');
    document.getElementById('urls').value = list;
    return { app: new StreetViewApp(), elements };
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
    elements['avoid-duplicates-toggle'].listeners.change({ target: { checked: true } });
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
