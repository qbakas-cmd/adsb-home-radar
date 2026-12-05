/* Views backed by the collector. The main radar, alerts and settings use the frame modules. */
(() => {
    const panel = $("betaPanel");
    const nav = $("betaNav");
    const body = $("betaBody");
    const title = $("betaTitle");
    const labels = ["Dashboard", "Flight Replay", "Heatmap", "Diagnostyka"];
    let request = null;
    let animation = 0;
    let hex = "";

    function stop() {
        request?.abort();
        clearInterval(animation);
    }

    async function get(path, signal) {
        const response = await fetch(path, {signal, cache: "no-store"});
        if (!response.ok) throw Error(response.status);
        return response.json();
    }

    function button(parent, label, action) {
        const element = labNode("button", label, parent);
        element.type = "button";
        element.onclick = action;
        return element;
    }

    function metric(value, factor, unit) {
        return Number.isFinite(value) ? Math.round(value * factor).toLocaleString("pl-PL") + " " + unit : "—";
    }

    function date(value) {
        return value ? new Date(value * 1000).toLocaleString("pl-PL") : "—";
    }

    function card(grid, label, value, detail) {
        const tile = labNode("div", undefined, grid);
        tile.className = "beta-stat";
        labNode("span", label, tile);
        labNode("strong", String(value), tile);
        if (detail) labNode("small", detail, tile);
    }

    async function dashboard(signal) {
        const [days, records, health, traffic] = await Promise.all(
            ["/api/days", "/api/records", "/health", "/api/live"].map(path => get(path, signal))
        );
        signal.throwIfAborted();
        const grid = labNode("div", undefined, body);
        grid.className = "beta-grid";
        card(grid, "Odebrane samoloty", health.aircraft, "Z pozycją: " + health.positioned);
        card(grid, "Ostatni dzień obserwacji", days[0]?.aircraft ?? 0, days[0]?.day);
        const high = records.highest[0];
        const fast = records.fastest[0];
        const low = records.lowest[0];
        card(grid, "Najwyżej", metric(high?.max_alt_ft, .3048, "m"), high?.callsign || high?.hex);
        card(grid, "Najszybciej", metric(fast?.max_speed_kt, 1.852, "km/h"), fast?.callsign || fast?.hex);
        card(grid, "Najniżej", metric(low?.min_alt_ft, .3048, "m"), low?.callsign || low?.hex);
        card(grid, "Odbiornik", health.error ? "Brak łączności" : "Online", date(health.last_success));
        labNode("h3", "Ruch na żywo", body);
        if (!traffic.length) labNode("p", "Brak świeżych pozycji.", body);
        const table = labTable(body, ["Samolot", "Wysokość", "Prędkość"], []);
        for (const plane of traffic.slice(0, 5)) {
            const row = table.insertRow();
            button(row.insertCell(), plane.flight?.trim() || plane.hex, () => {
                hex = plane.hex;
                view("Flight Replay");
            });
            row.insertCell().textContent = metric(plane.alt_baro, .3048, "m");
            row.insertCell().textContent = metric(plane.gs, 1.852, "km/h");
        }
        labNode("h3", "Wykrycia w ostatnich dniach", body);
        labNode("p", days.slice(0, 7).map(day => day.day + " · " + day.aircraft).join("  |  ") || "Brak historii.", body);
        button(body, "Odśwież", () => view("Dashboard"));
    }

    function plot(root, samples) {
        const width = 800, height = 440;
        const rad = Math.PI / 180;
        const base = samples[0].lon;
        const lon = point => ((point.lon - base + 540) % 360) - 180;
        const lats = samples.map(point => point.lat);
        const lons = samples.map(lon);
        const centerLat = (Math.min(...lats) + Math.max(...lats)) / 2;
        const centerLon = (Math.min(...lons) + Math.max(...lons)) / 2;
        const cosine = Math.max(.02, Math.cos(centerLat * rad));
        const scale = Math.min(720 / Math.max(.12, (Math.max(...lons) - Math.min(...lons)) * cosine),
                               360 / Math.max(.12, Math.max(...lats) - Math.min(...lats)));
        const x = point => width / 2 + (lon(point) - centerLon) * cosine * scale;
        const y = point => height / 2 - (point.lat - centerLat) * scale;
        const svg = labSvg(root, "0 0 800 440");
        svg.classList.add("beta-plot");
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", "Mapa pozycji z siatką geograficzną i miejscowościami");
        for (let n = 1; n < 8; n++) {
            labShape(svg, "line", {x1:n*100, y1:0, x2:n*100, y2:height, stroke:"#294c60"});
            const lng = ((base + centerLon + (n*100-width/2)/(scale*cosine) + 540) % 360) - 180;
            labShape(svg, "text", {x:n*100+3, y:height-8, fill:"#a5c8d7", "font-size":10}, lng.toFixed(2)+"°");
        }
        for (let n = 1; n < 5; n++) {
            labShape(svg, "line", {x1:0, y1:n*90, x2:width, y2:n*90, stroke:"#294c60"});
            labShape(svg, "text", {x:4, y:n*90-4, fill:"#a5c8d7", "font-size":10},
                     (centerLat-(n*90-height/2)/scale).toFixed(2)+"°");
        }
        const locations = [["Odbiornik", HOME_LAT, HOME_LON], ...TOWNS];
        const labels = [];
        for (const [name, lat, lng] of locations) {
            const point = {lat, lon:lng};
            const px = x(point), py = y(point);
            if (px < 32 || px > width-84 || py < 16 || py > height-24) continue;
            labShape(svg,"circle",{cx:px,cy:py,r:2.5,fill:"#c0d8a1"});
            if (labels.some(([lx, ly]) => Math.abs(lx-px)<55 && Math.abs(ly-py)<13)) continue;
            labels.push([px,py]);
            labShape(svg,"text",{x:px+5,y:py-4,fill:"#e0e8ce","font-size":11},name);
        }
        labNode("small", "Podkład lokalny · siatka geograficzna i miejscowości z radaru", root);
        return {svg, x, y};
    }

    async function heatmap(signal) {
        const points = await get("/api/heatmap", signal);
        signal.throwIfAborted();
        labNode("p", "Gęstość próbek pozycji · ostatnie 24 godziny", body);
        if (!points.length) {
            labNode("p", "Brak zapisanych pozycji.", body);
            return;
        }
        const {svg, x, y} = plot(body, points);
        const max = Math.max(...points.map(p => p.samples));
        for (const p of points) {
            const dot = labShape(svg,"circle",{cx:x(p),cy:y(p),r:4+16*Math.sqrt(p.samples/max),
                                 fill:"#ffad52",opacity:.28});
            labShape(dot,"title",{},p.samples+" próbek");
        }
    }

    function replay(signal) {
        const controls = labNode("div", undefined, body);
        controls.className = "beta-controls";
        const label = labNode("label", "Adres ICAO ", controls);
        const input = labNode("input", undefined, label);
        input.maxLength = 6;
        input.value = hex;
        input.placeholder = "np. 490d0b";
        const result = labNode("div", undefined, body);
        let sequence = 0;
        async function load() {
            const id = ++sequence;
            clearInterval(animation);
            result.replaceChildren();
            hex = input.value.trim().toLowerCase();
            if (!/^[0-9a-f]{6}$/.test(hex)) {
                labNode("p", "Wpisz sześć znaków szesnastkowych.", result);
                return;
            }
            try {
                const points = await get("/api/track?hex=" + hex, signal);
                if (signal.aborted || id !== sequence) return;
                if (!points.length) {
                    labNode("p", "Brak pozycji tego samolotu w ostatnich 24 godzinach.", result);
                    return;
                }
                const {svg, x, y} = plot(result, points);
                let path = "";
                points.forEach((p,i) => {
                    path += (i && p.bucket-points[i-1].bucket <= 90 ? " L" : " M") + x(p) + " " + y(p);
                });
                labShape(svg, "path", {d:path,stroke:"#64dce8","stroke-width":2,fill:"none"});
                const marker = labShape(svg,"circle",{r:7,fill:"#ffd24d",stroke:"#071522","stroke-width":2});
                const row = labNode("div", undefined, result);
                row.className = "beta-controls";
                const slider = labNode("input", undefined, row);
                slider.type = "range";
                slider.min = points[0].bucket;
                slider.max = points.at(-1).bucket;
                slider.value = slider.min;
                slider.setAttribute("aria-label", "Czas odtworzenia");
                const info = labNode("output", "", result);
                function draw() {
                    const second = Number(slider.value);
                    const next = points.findIndex(p => p.bucket > second);
                    const p = points[next < 0 ? points.length-1 : Math.max(0,next-1)];
                    const upcoming = points[next];
                    const gap = upcoming && upcoming.bucket-p.bucket;
                    const mix = gap > 0 && gap <= 90 ? (second-p.bucket)/gap : 0;
                    marker.setAttribute("cx", x(p) + mix*(x(upcoming || p)-x(p)));
                    marker.setAttribute("cy", y(p) + mix*(y(upcoming || p)-y(p)));
                    marker.style.visibility = gap > 90 && second > p.bucket ? "hidden" : "visible";
                    info.textContent = date(second)+" · "+metric(p.alt_ft,.3048,"m")+" · "+metric(p.speed_kt,1.852,"km/h");
                }
                slider.oninput = draw;
                const play = button(row,"Odtwórz", () => {
                    if (animation) {
                        clearInterval(animation);
                        animation = 0;
                        play.textContent = "Odtwórz";
                        return;
                    }
                    if (slider.value === slider.max) slider.value = slider.min;
                    play.textContent = "Pauza";
                    animation = setInterval(() => {
                        slider.value = Number(slider.value)+30;
                        draw();
                        if (slider.value === slider.max) play.click();
                    }, 250);
                });
                play.disabled = points.length < 2;
                draw();
            } catch (error) {
                if (!signal.aborted && id === sequence) labNode("p","Błąd odczytu trasy.",result);
            }
        }
        button(controls, "Pokaż trasę", load);
        input.onkeydown = event => { if (event.key === "Enter") load(); };
        if (hex) load();
    }

    async function diagnostics(signal) {
        const health = await get("/health", signal);
        signal.throwIfAborted();
        labTable(body, ["Parametr", "Stan"], [
            ["Wersja", health.version], ["Kolektor", health.error || "Online"],
            ["Ostatni zapis", date(health.last_success)], ["Wiadomości odbiornika", health.messages ?? "—"],
            ["Zapis pozycji", health.positions_paused ? "Wstrzymany przez limit bazy" : "Włączony"],
            ["MQTT", health.mqtt], ["Lokalne MP3", $("spHealth").textContent]
        ]);
        const link = labNode("a", "Pobierz historię dzienną (JSON)", body);
        link.href = "/api/export";
        labNode("p", "Eksport obejmuje do 50 000 rekordów z maksymalnie 90 dni z obserwacjami. Kopię pełnej bazy tworzy polecenie serwisowe opisane w instrukcji.", body);
    }

    async function view(label) {
        stop();
        animation = 0;
        request = new AbortController();
        const {signal} = request;
        title.textContent = label;
        body.replaceChildren();
        for (const tab of nav.children) {
            if (tab.textContent === label) tab.setAttribute("aria-current","page");
            else tab.removeAttribute("aria-current");
        }
        try {
            const render = {Dashboard:dashboard, "Flight Replay":replay, Heatmap:heatmap, Diagnostyka:diagnostics};
            await render[label](signal);
        } catch (error) {
            if (!signal.aborted) labNode("p","Błąd odczytu danych aplikacji.",body);
        }
    }

    labels.forEach(label => button(nav,label,() => view(label)));
    $("betaOpen").onclick = () => {
        panel.showModal();
        view("Dashboard");
    };
    panel.addEventListener("close", stop);
    setInterval(() => {
        if (panel.open && title.textContent === "Dashboard" && !body.contains(document.activeElement) && body.children.length) {
            view("Dashboard");
        }
    }, 15000);
    if ("serviceWorker" in navigator && window.isSecureContext) {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
})();
