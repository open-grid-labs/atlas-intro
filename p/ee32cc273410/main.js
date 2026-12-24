(() => {
	"use strict";

	const SVG = "http://www.w3.org/2000/svg";
	const $ = (s, r = document) => r.querySelector(s);
	const el = (tag, attrs = {}, parent) => {
		const n = document.createElementNS(SVG, tag);
		for (const k in attrs) n.setAttribute(k, attrs[k]);
		if (parent) parent.appendChild(n);
		return n;
	};

	// Small seeded PRNG so the map and QR look the same on every load.
	const rng = (seed) => () => {
		seed |= 0;
		seed = (seed + 0x6D2B79F5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};

	/* ───────────── Hero map ───────────── */

	const RINGS = [125, 245, 355];
	const streets = $("#streets");
	const ringsG = $("#rings");
	const routesG = $("#routes");
	const nodesG = $("#nodes");

	function drawStreets() {
		const r = rng(7);
		el("path", {class: "river", d: "M-430 -150 C -260 -80, -250 120, -110 230 S 160 360, 430 300"}, streets);
		el("rect", {class: "park", x: 60, y: -250, width: 120, height: 90, rx: 18}, streets);
		el("rect", {class: "park", x: -300, y: 40, width: 80, height: 110, rx: 18}, streets);

		for (let y = -390; y <= 390; y += 62 + r() * 20) {
			const tilt = (r() - 0.5) * 40;
			let d = `M-420 ${y - tilt}`;
			for (let x = -280; x <= 420; x += 140) d += ` L${x} ${y + (x / 420) * tilt + (r() - 0.5) * 14}`;
			el("path", {class: "st", d}, streets);
		}
		for (let x = -390; x <= 390; x += 70 + r() * 26) {
			const tilt = (r() - 0.5) * 50;
			let d = `M${x - tilt} -420`;
			for (let y = -280; y <= 420; y += 140) d += ` L${x + (y / 420) * tilt + (r() - 0.5) * 14} ${y}`;
			el("path", {class: "st", d}, streets);
		}
		el("path", {class: "st st--main", d: "M-420 300 C -200 120, 60 60, 420 -260"}, streets);
		el("path", {class: "st st--main", d: "M-120 -420 C -60 -150, 40 120, 20 420"}, streets);
	}

	// Helpers: Level 1 = your emergency list, 2 = volunteers, 3 = professionals.
	const helpers = [];

	function placeHelpers() {
		const r = rng(42);
		const spec = [
			{level: 1, n: 4, min: 62, max: 105},
			{level: 2, n: 9, min: 155, max: 225},
			{level: 3, n: 4, min: 280, max: 335},
		];
		for (const s of spec) {
			const offset = r() * Math.PI * 2;
			for (let i = 0; i < s.n; i++) {
				const a = offset + (i / s.n) * Math.PI * 2 + (r() - 0.5) * 0.5;
				const d = s.min + r() * (s.max - s.min);
				const x = Math.cos(a) * d, y = Math.sin(a) * d;
				let node;
				if (s.level === 3) {
					node = el("g", {class: "node node--3", transform: `translate(${x} ${y})`}, nodesG);
					el("rect", {x: -9, y: -9, width: 18, height: 18, rx: 4}, node);
					el("path", {d: "M-4.5 0h9M0 -4.5v9"}, node);
				} else {
					node = el("circle", {
						class: `node node--${s.level}`,
						cx: x,
						cy: y,
						r: s.level === 1 ? 7 : 5.5
					}, nodesG);
				}
				helpers.push({level: s.level, x, y, d, node, mover: null, route: null, arrived: false});
			}
		}
		RINGS.forEach((rad, i) => el("circle", {class: `ring ring--${i + 1}`, r: rad}, ringsG));
	}

	drawStreets();
	placeHelpers();

	/* ───────────── SOS demo ───────────── */

	const map = $("#map");
	const sosBtn = $("#sosBtn");
	const levelsBox = $("#levels");
	const subform = $("#subform");
	const log = $("#log");
	const foot = $("#consoleFoot");
	const meta = $("#incMeta");
	const title = $("#incTitle");
	const autoNote = $("#autoNote");
	const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

	const AUTO_NOTE = autoNote.textContent;
	const IDLE_META = meta.textContent;

	let state = null;

	const fmt = (ms) => {
		const s = Math.floor(ms / 1000);
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
	};

	function say(text, good) {
		const li = document.createElement("li");
		if (good) li.className = "is-good";
		const t = document.createElement("time");
		t.textContent = fmt(performance.now() - state.start);
		li.append(t, document.createTextNode(text));
		log.appendChild(li);
	}

	function wave(level) {
		if (reduce) return;
		const w = el("circle", {class: `wave wave--${level}`, r: RINGS[level - 1]}, ringsG);
		setTimeout(() => w.remove(), 1700);
	}

	function updateMeta() {
		const moving = helpers.filter((h) => h.mover && !h.arrived).length;
		const here = helpers.filter((h) => h.arrived).length;
		meta.textContent = `Level ${state.level}. ${moving} on the way, ${here} arrived.`;
	}

	function alertLevel(level) {
		ringsG.querySelector(`.ring--${level}`).classList.add("is-on");
		wave(level);
		const group = helpers.filter((h) => h.level === level);
		group.forEach((h, i) => {
			setTimeout(() => {
				if (!state) return;
				h.node.classList.add("is-lit");
				// Not everyone can come: one volunteer declines, to show accept/decline.
				if (level === 2 && i === 4) return;
				dispatch(h);
			}, 250 + i * 160 + (h.d / 400) * 600);
		});
	}

	function dispatch(h) {
		const stop = 20 + Math.random() * 10;
		const ux = -h.x / h.d, uy = -h.y / h.d;
		const ex = -ux * stop, ey = -uy * stop;
		h.route = el("line", {class: `route route--${h.level}`, x1: h.x, y1: h.y, x2: ex, y2: ey}, routesG);
		h.mover = el("circle", {class: `mover mover--${h.level}`, cx: h.x, cy: h.y, r: h.level === 3 ? 5 : 4}, routesG);
		const speed = h.level === 1 ? 8 : h.level === 2 ? 11 : 17; // map units per second
		h.trip = {t0: performance.now(), dur: ((h.d - stop) / speed) * 1000, ex, ey};
		updateMeta();
	}

	function tick(now) {
		if (!state) return;
		for (const h of helpers) {
			if (!h.mover || h.arrived) continue;
			const k = Math.min(1, (now - h.trip.t0) / h.trip.dur);
			const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
			const x = h.x + (h.trip.ex - h.x) * e;
			const y = h.y + (h.trip.ey - h.y) * e;
			h.mover.setAttribute("cx", x);
			h.mover.setAttribute("cy", y);
			h.route.setAttribute("x1", x);
			h.route.setAttribute("y1", y);
			if (k >= 1) arrive(h);
		}
		state.raf = requestAnimationFrame(tick);
	}

	function arrive(h) {
		h.arrived = true;
		h.mover.classList.add("is-here");
		h.route.remove();
		state.here++;
		if (state.here === 1) {
			const who = h.level === 1 ? "Someone from your emergency list" : h.level === 2 ? "A volunteer" : "A doctor";
			say(`${who} has arrived. FindMyAtlas confirmed it by location.`, true);
		}
		if (state.here === 3) {
			say("Enough help has arrived, so automatic escalation is off.", true);
			autoNote.textContent = "Help has reached you. This incident won't escalate on its own.";
		}
		updateMeta();
	}

	function startSOS() {
		state = {
			start: performance.now(),
			level: 1,
			here: 0,
			id: "ATL-" + Math.floor(10000 + Math.random() * 89999),
			raf: 0,
		};
		map.classList.add("is-live");
		sosBtn.disabled = true;
		sosBtn.textContent = "Sent";
		title.textContent = `Incident ${state.id}`;
		levelsBox.hidden = false;
		foot.hidden = false;
		say(`SOS sent for Medical Emergency. Incident ${state.id} is open.`);
		say("Your emergency list is alerted: 4 people, all at once.");
		alertLevel(1);
		updateMeta();
		state.raf = requestAnimationFrame(tick);
	}

	function raise(to) {
		if (!state) return;
		if (to >= 2 && state.level < 2) {
			state.level = 2;
			say(`Raised to Level 2 on the same incident, ${state.id}. 9 verified volunteers nearby are alerted.`);
			alertLevel(2);
			levelsBox.querySelector('[data-level="2"]').disabled = true;
		}
		if (to === 3) {
			levelsBox.querySelector('[data-level="3"]').disabled = true;
			subform.hidden = false;
			subform.querySelector("button").focus();
		}
		updateMeta();
	}

	function chooseSub(sub) {
		subform.hidden = true;
		state.level = 3;
		const what = sub === "General" ? "a general medical emergency" : sub.toLowerCase();
		say(`Level 3: 4 doctors and ambulance partners suited to ${what} are alerted.`);
		alertLevel(3);
		updateMeta();
	}

	function reset() {
		if (state) cancelAnimationFrame(state.raf);
		state = null;
		map.classList.remove("is-live");
		for (const h of helpers) {
			h.node.classList.remove("is-lit");
			h.mover = h.route = null;
			h.arrived = false;
		}
		routesG.replaceChildren();
		ringsG.querySelectorAll(".ring").forEach((r) => r.classList.remove("is-on"));
		ringsG.querySelectorAll(".wave").forEach((w) => w.remove());
		log.replaceChildren();
		levelsBox.hidden = true;
		levelsBox.querySelectorAll("button").forEach((b) => (b.disabled = false));
		subform.hidden = true;
		foot.hidden = true;
		autoNote.textContent = AUTO_NOTE;
		meta.textContent = IDLE_META;
		title.textContent = "Medical Emergency";
		sosBtn.disabled = false;
		sosBtn.textContent = "SOS";
		sosBtn.focus();
	}

	sosBtn.addEventListener("click", startSOS);
	levelsBox.addEventListener("click", (e) => {
		const b = e.target.closest("[data-level]");
		if (b && !b.disabled) raise(Number(b.dataset.level));
	});
	subform.addEventListener("click", (e) => {
		const b = e.target.closest("[data-sub]");
		if (b) chooseSub(b.dataset.sub);
	});
	$("#resetBtn").addEventListener("click", reset);

	/* ───────────── Categories ───────────── */

	const MEDICAL_SUBS = [
		"Chest pain", "Difficulty breathing", "Stroke / sudden weakness", "Unconscious", "Severe bleeding",
		"Seizure", "Serious injury", "Road accident", "Choking", "Diabetic emergency", "Poisoning / overdose",
		"Snake bite", "Burn / electrical injury", "Heat stroke", "Pregnancy / childbirth", "Severe dehydration",
		"High fever / infection", "Severe abdominal pain", "Head injury", "Fall / fracture",
	];

	const CATS = [
		{
			name: "Medical Emergency",
			icon: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.1 4.1 0 0 1 12 7.4a4.1 4.1 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z"/><path d="M7 12h2.5l1.3-2.2 2 4 1.3-1.8H17"/>',
			text: "Sudden illness or injury. Pick from 20 specific conditions, or General if you're not sure. FindMyAtlas never holds back an SOS because you don't know what's wrong.",
			tag: "Escalates on its own if help doesn't arrive",
			subs: true
		},
		{
			name: "Personal Safety",
			icon: '<path d="M12 3l7 3v5.2c0 4.4-3 8-7 9.8-4-1.8-7-5.4-7-9.8V6z"/><path d="M9 12l2 2 4-4"/>',
			text: "You feel unsafe or threatened, at home, on the street or on the way back. Your people see where you are and can come to you."
		},
		{
			name: "Crime / Assault", icon: '<path d="M12 3.5l9 16H3z"/><path d="M12 10v4.5M12 17v.01"/>',
			text: "A crime is happening or has just happened, to you or near you."
		},
		{
			name: "Child Emergency",
			icon: '<circle cx="12" cy="6" r="2.5"/><path d="M7 11.5l5-2 5 2M12 9.5V15M9.5 21l2.5-6 2.5 6"/>',
			text: "A child is hurt, unwell or in danger. If they're one of your dependents, you can raise it on their behalf."
		},
		{
			name: "Elder Care",
			icon: '<circle cx="10" cy="5" r="2.2"/><path d="M10 8v6l-2.5 7M10 14l3 7M10 10.5l4.5 1.5M16.5 12v9"/>',
			text: "An older family member has fallen, feels unwell or needs someone right now. Raise it for them from your dependents list."
		},
		{
			name: "Missing Person",
			icon: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><circle cx="10.5" cy="9" r="1.7"/><path d="M7.7 13.6a3.2 3.2 0 0 1 5.6 0"/>',
			text: "Someone you know can't be found. Helpers go out and search rather than coming to you.",
			tag: "Doesn't escalate on its own. Helpers don't come to you, so FindMyAtlas can't tell when help has arrived.",
			no: true
		},
		{
			name: "Blood Emergency",
			icon: '<path d="M12 3s6 6.6 6 11.2a6 6 0 0 1-12 0C6 9.6 12 3 12 3z"/><path d="M12 11.5v5.5M9.3 14.2h5.4"/>',
			text: "Someone urgently needs blood. Volunteers nearby who chose to help with blood requests are alerted."
		},
		{
			name: "Road Accident",
			icon: '<path d="M4 16.5v-3.2L6.2 8h11.6l2.2 5.3v3.2z"/><circle cx="7.5" cy="17" r="1.6"/><circle cx="16.5" cy="17" r="1.6"/><path d="M5 13h14"/>',
			text: "A crash on the road, whether you're in it or you've just seen it."
		},
		{
			name: "Animal Emergency",
			icon: '<circle cx="7" cy="10" r="1.7"/><circle cx="10.3" cy="6.3" r="1.7"/><circle cx="13.7" cy="6.3" r="1.7"/><circle cx="17" cy="10" r="1.7"/><path d="M12 11.5c-2.6 0-5 3.5-5 5.6 0 1.6 1.3 2.4 2.6 2.4 1 0 1.5-.5 2.4-.5s1.4.5 2.4.5c1.3 0 2.6-.8 2.6-2.4 0-2.1-2.4-5.6-5-5.6z"/>',
			text: "An animal is injured or in danger and needs help."
		},
	];

	const pad = $(".pad");
	const info = $("#catinfo");

	function showCat(i) {
		const c = CATS[i];
		pad.querySelectorAll(".catbtn").forEach((b, j) => b.setAttribute("aria-pressed", String(j === i)));
		info.innerHTML = "";
		const h = document.createElement("h3");
		h.textContent = c.name;
		const p = document.createElement("p");
		p.textContent = c.text;
		info.append(h, p);
		if (c.tag) {
			const t = document.createElement("span");
			t.className = "tag" + (c.no ? " tag--no" : "");
			t.textContent = c.tag;
			info.append(t);
		}
		if (c.subs) {
			const ul = document.createElement("ul");
			ul.className = "subs";
			ul.setAttribute("aria-label", "Medical Emergency conditions");
			for (const s of MEDICAL_SUBS) {
				const li = document.createElement("li");
				li.textContent = s;
				ul.append(li);
			}
			const g = document.createElement("li");
			g.className = "is-general";
			g.textContent = "General";
			ul.append(g);
			info.append(ul);
		}
	}

	CATS.forEach((c, i) => {
		const b = document.createElement("button");
		b.type = "button";
		b.className = "catbtn";
		b.setAttribute("aria-pressed", "false");
		b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${c.icon}</svg><span>${c.name}</span>`;
		b.addEventListener("click", () => showCat(i));
		pad.append(b);
	});
	showCat(0);

	/* ───────────── Sample QR ───────────── */

	(function drawQR() {
		const cv = $("#qrcode");
		const ctx = cv.getContext("2d");
		const N = 29, s = cv.width / N, r = rng(2026);
		ctx.fillStyle = "#FAFCFB";
		ctx.fillRect(0, 0, cv.width, cv.height);
		ctx.fillStyle = "#0F2629";
		const inFinder = (x, y) => (x < 8 && y < 8) || (x > N - 9 && y < 8) || (x < 8 && y > N - 9);
		for (let y = 0; y < N; y++)
			for (let x = 0; x < N; x++)
				if (!inFinder(x, y) && r() > 0.52) ctx.fillRect(x * s, y * s, s + 0.3, s + 0.3);
		const finder = (fx, fy) => {
			ctx.fillStyle = "#0F2629";
			ctx.fillRect(fx * s, fy * s, 7 * s, 7 * s);
			ctx.fillStyle = "#FAFCFB";
			ctx.fillRect((fx + 1) * s, (fy + 1) * s, 5 * s, 5 * s);
			ctx.fillStyle = "#0F2629";
			ctx.fillRect((fx + 2) * s, (fy + 2) * s, 3 * s, 3 * s);
		};
		finder(0, 0);
		finder(N - 7, 0);
		finder(0, N - 7);
		// Atlas mark in the middle
		const c = cv.width / 2;
		ctx.fillStyle = "#FAFCFB";
		ctx.beginPath();
		ctx.arc(c, c, s * 3.6, 0, Math.PI * 2);
		ctx.fill();
		ctx.strokeStyle = "#F4A62A";
		ctx.lineWidth = s * 0.7;
		ctx.beginPath();
		ctx.arc(c, c, s * 2.4, 0, Math.PI * 2);
		ctx.stroke();
		ctx.fillStyle = "#EF4B3F";
		ctx.beginPath();
		ctx.arc(c, c, s * 1.1, 0, Math.PI * 2);
		ctx.fill();
	})();

	/* ───────────── Marketplace: pick a professional, then follow the job ───────────── */

	const PROS = [
		{name: "Farhan S.", initials: "FS", score: 4.9, jobs: 341, km: 3.1, price: 349, preferred: true},
		{name: "Arjun K.", initials: "AK", score: 4.8, jobs: 212, km: 1.2, price: 299},
		{name: "Meena R.", initials: "MR", score: 4.6, jobs: 87, km: 2.4, price: 249},
	];
	const offerList = $(".offers__list");
	const steps = [...document.querySelectorAll("#jobTrack li")];
	const jobBtn = $("#jobBtn");
	const jobStatus = $("#jobStatus");
	let pro = null;
	let stepAt = 0;

	const STATUS = [
		() => "Your request went to eligible electricians nearby. Pick one of the people who accepted.",
		(p) => `You picked ${p.name}. They're booked for today, 6 to 8 pm. You can still reschedule.`,
		(p) => `${p.name} is on the way. Follow them on the map.`,
		(p) => `${p.name} has arrived.`,
		() => "Work has started. Before photos are saved with the job.",
		() => "Done. After photos are saved with the job.",
		(p) => `You rated ${p.name} and they rated you. Both reviews are verified because the job really happened.`,
	];

	PROS.forEach((p, i) => {
		const b = document.createElement("button");
		b.type = "button";
		b.className = "offer";
		b.setAttribute("role", "radio");
		b.setAttribute("aria-checked", "false");
		b.innerHTML =
			`<span class="prof__avatar prof__avatar--sm" aria-hidden="true">${p.initials}</span>` +
			`<span class="offer__body"><span class="offer__name">${p.name}${p.preferred ? ' <span class="offer__pref">Your preferred professional</span>' : ""}</span>` +
			`<span class="offer__meta">Trust score ${p.score} from ${p.jobs} jobs, ${p.km} km away</span></span>` +
			`<span class="offer__price">₹${p.price}<small>visit</small></span>`;
		b.addEventListener("click", () => pick(i));
		offerList.append(b);
	});

	function pick(i) {
		pro = PROS[i];
		offerList.querySelectorAll(".offer").forEach((b, j) => b.setAttribute("aria-checked", String(j === i)));
		$("#jobAvatar").textContent = pro.initials;
		$("#jobName").textContent = `${pro.name}, electrician`;
		jobBtn.disabled = false;
		stepAt = 1;
		paintJob();
	}

	function paintJob() {
		steps.forEach((li, i) => {
			li.classList.toggle("is-done", i < stepAt);
			li.classList.toggle("is-now", i === stepAt);
			if (i === stepAt) li.setAttribute("aria-current", "step");
			else li.removeAttribute("aria-current");
		});
		jobStatus.textContent = STATUS[stepAt](pro);
		const done = stepAt === steps.length - 1;
		if (pro) $("#jobTrust").textContent = `Trust score ${pro.score} from ${pro.jobs + (done ? 1 : 0)} verified jobs`;
		jobBtn.textContent = done ? "Start a new request" : "Move the job along";
	}

	jobBtn.addEventListener("click", () => {
		if (stepAt === steps.length - 1) {
			pro = null;
			stepAt = 0;
			offerList.querySelectorAll(".offer").forEach((b) => b.setAttribute("aria-checked", "false"));
			$("#jobAvatar").textContent = "?";
			$("#jobName").textContent = "No one picked yet";
			$("#jobTrust").textContent = "Pick a professional to start the job";
			jobBtn.disabled = true;
			jobBtn.textContent = "Move the job along";
			paintJob();
			offerList.querySelector(".offer").focus();
			return;
		}
		stepAt++;
		paintJob();
	});
	paintJob();

	/* ───────────── Volunteer settings ───────────── */

	const volSwitch = $("#volSwitch");
	const volRadius = $("#volRadius");
	const volChips = $("#volChips");
	const volNote = $("#volNote");
	const picked = new Set(["Medical Emergency", "Road Accident", "Blood Emergency"]);

	CATS.forEach((c) => {
		const b = document.createElement("button");
		b.type = "button";
		b.textContent = c.name;
		b.setAttribute("aria-pressed", String(picked.has(c.name)));
		b.addEventListener("click", () => {
			picked.has(c.name) ? picked.delete(c.name) : picked.add(c.name);
			b.setAttribute("aria-pressed", String(picked.has(c.name)));
			paintVol();
		});
		volChips.append(b);
	});

	function paintVol() {
		const on = volSwitch.getAttribute("aria-checked") === "true";
		const km = Number(volRadius.value);
		$("#volOut").textContent = `${km} km`;
		$("#volRing").setAttribute("r", km * 10);
		$(".volcard").classList.toggle("is-off", !on);
		const n = picked.size;
		volNote.textContent = !on
			? "You're unavailable, so you won't get any alerts."
			: n === 0
				? "Pick at least one category to start getting alerts."
				: `You'll be alerted for ${n} categor${n === 1 ? "y" : "ies"} within ${km} km.`;
	}

	volSwitch.addEventListener("click", () => {
		volSwitch.setAttribute("aria-checked", String(volSwitch.getAttribute("aria-checked") !== "true"));
		paintVol();
	});
	volRadius.addEventListener("input", paintVol);
	paintVol();

	/* ───────────── Pricing calculator ───────────── */

	const catIn = $("#catCount"), swapIn = $("#swapCount");

	function calc() {
		const cats = Number(catIn.value), swaps = Number(swapIn.value);
		const monthly = (cats - 9) * 10;
		const paidSwaps = Math.max(0, swaps - 4);
		$("#catOut").textContent = cats;
		$("#swapOut").textContent = swaps;
		$("#monthly").textContent = `₹${monthly}`;
		$("#oneoff").textContent = `₹${paidSwaps * 10}`;
		const freeLeft = Math.max(0, 4 - swaps);
		$("#calcNote").textContent =
			monthly === 0 && paidSwaps === 0
				? `Everything you've chosen so far is free. You have ${freeLeft} free swap${freeLeft === 1 ? "" : "s"} left.`
				: "SOS itself is still free, at every level.";
	}

	catIn.addEventListener("input", calc);
	swapIn.addEventListener("input", calc);
	calc();
})();
