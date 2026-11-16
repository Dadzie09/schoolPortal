// PARENTS TAB
// Uses API_URL from script.js (loaded first)

(function () {

    const summaryText = document.getElementById("parent-summary");
    const createBtn = document.getElementById("create-parents-btn");
    const progressText = document.getElementById("parent-progress");
    const errorText = document.getElementById("parent-error");
    const resultsBox = document.getElementById("parent-results");
    const resultsTable = document.getElementById("parent-results-table");
    const downloadBtn = document.getElementById("download-pins-btn");
    const copyBtn = document.getElementById("copy-pins-btn");
    const copyNote = document.getElementById("copy-note");
    const list = document.getElementById("parent-list");
    const emptyText = document.getElementById("empty-parents");

    let parents = [];
    let lastLogins = [];   // the PINs shown on screen. Never stored anywhere else.

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    function showError(message) {
        progressText.textContent = "";
        errorText.textContent = message;
    }

    // Sends a request. Returns { ok, data }, or null if the server cannot be reached.
    async function request(path, method) {

        try {
            const response = await fetch(API_URL + path, {
                method: method || "GET",
                headers: authHeaders()
            });

            const data = await response.json();

            return { ok: response.ok, data: data };

        } catch (error) {
            showError("Cannot reach the server. Is it running?");
            return null;
        }

    }

    // ---- The PIN table, download and copy ----

    function showResults(logins) {

        lastLogins = logins;

        resultsTable.innerHTML = "";
        copyNote.textContent = "";

        const wrap = document.createElement("div");
        wrap.style.overflowX = "auto";

        const table = document.createElement("table");
        table.className = "w-full border-collapse text-[0.92rem]";

        const head = document.createElement("tr");

        ["Parent", "Phone", "PIN", "Children"].forEach((title) => {
            const th = document.createElement("th");
            th.className = "text-left px-1 py-[5px] border-b-2 border-b-black font-bold text-zinc-600";
            th.textContent = title;
            head.appendChild(th);
        });

        table.appendChild(head);

        logins.forEach((l) => {

            const row = document.createElement("tr");

            [l.parent_name, l.phone, l.pin, l.children].forEach((value, index) => {
                const td = document.createElement("td");
                td.className = "px-1 py-[6px] border-b" + (index === 2 ? " font-bold" : "");
                td.textContent = value;
                row.appendChild(td);
            });

            table.appendChild(row);

        });

        wrap.appendChild(table);
        resultsTable.appendChild(wrap);

        resultsBox.classList.remove("hidden");

    }

    // PINs are shown once. Clear them when the tab is opened again.
    function hideResults() {

        lastLogins = [];

        resultsTable.innerHTML = "";
        copyNote.textContent = "";

        resultsBox.classList.add("hidden");

    }

    function csvQuote(value) {
        return '"' + String(value).replace(/"/g, '""') + '"';
    }

    // Text cells: a leading = + - @ could run as a formula in Excel, so it is made harmless
    function csvText(value) {

        let text = String(value);

        if (/^[=+\-@\t\r]/.test(text)) {
            text = "'" + text;
        }

        return csvQuote(text);

    }

    // Phone numbers are written so Excel keeps the leading 0
    function csvPhone(phone) {
        return csvQuote('="' + String(phone).replace(/\D/g, "") + '"');
    }

    function downloadCsv() {

        if (lastLogins.length === 0) {
            return;
        }

        const lines = ["Parent,Phone,PIN,Children"];

        lastLogins.forEach((l) => {
            lines.push([
                csvText(l.parent_name),
                csvPhone(l.phone),
                csvText(l.pin),
                csvText(l.children)
            ].join(","));
        });

        // The first character makes Excel read the file as UTF-8
        const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");
        link.href = url;
        link.download = "parent-logins.csv";
        document.body.appendChild(link);
        link.click();
        link.remove();

        URL.revokeObjectURL(url);

    }

    async function copyText() {

        if (lastLogins.length === 0) {
            return;
        }

        const text = lastLogins
            .map((l) => l.parent_name + " - " + l.phone + " - PIN: " + l.pin)
            .join("\n");

        try {
            await navigator.clipboard.writeText(text);
            copyNote.textContent = "Copied.";
            return;
        } catch (error) {
            // Fall through to the older way below
        }

        const box = document.createElement("textarea");
        box.value = text;
        document.body.appendChild(box);
        box.select();

        let copied = false;

        try {
            copied = document.execCommand("copy");
        } catch (error) {
            copied = false;
        }

        box.remove();

        copyNote.textContent = copied ? "Copied." : "Could not copy. Use Download as csv instead.";

    }

    // ---- The parent list ----

    function renderSummary() {

        const total = parents.length;

        const needing = parents.filter((p) => !p.has_login && p.status === "active").length;

        if (total === 0) {
            summaryText.textContent = "";
        } else if (needing > 0) {
            summaryText.textContent = total + (total === 1 ? " parent. " : " parents. ") + needing + " still need a login.";
        } else {
            summaryText.textContent = total === 1 ? "The parent has a login." : "All " + total + " parents have a login.";
        }

        createBtn.textContent = needing > 0 ? "Create logins (" + needing + ")" : "Create logins";
        createBtn.disabled = needing === 0;
        createBtn.style.opacity = needing === 0 ? "0.5" : "1";
        createBtn.style.cursor = needing === 0 ? "not-allowed" : "pointer";

    }

    function renderList() {

        list.innerHTML = "";

        emptyText.classList.toggle("hidden", parents.length > 0);

        parents.forEach((p) => {

            const item = document.createElement("li");
            item.className = "border rounded p-3 mb-2 bg-white";

            const row = document.createElement("div");
            row.className = "flex items-center justify-between";

            const label = document.createElement("div");
            label.className = "flex items-center gap-2";

            const name = document.createElement("span");
            name.className = "font-semibold";
            name.textContent = p.parent_name;
            label.appendChild(name);

            if (!p.has_login) {
                const badge = document.createElement("span");
                badge.className = "bg-red-300 text-black font-bold py-0.5 px-1 rounded text-sm";
                badge.textContent = "NO LOGIN YET";
                label.appendChild(badge);
            }

            const resetBtn = document.createElement("button");
            resetBtn.type = "button";
            resetBtn.textContent = p.has_login ? "Reset PIN" : "Create PIN";
            resetBtn.className = "border rounded py-1 px-3 hover:bg-zinc-200 bg-white font-bold text-emerald-800";
            resetBtn.addEventListener("click", () => resetPin(p));

            row.appendChild(label);
            row.appendChild(resetBtn);

            const phone = document.createElement("p");
            phone.className = "text-zinc-500";
            phone.textContent = p.phone;

            const children = document.createElement("p");
            children.className = "text-zinc-500";
            children.textContent = "Children: " + (p.children || "none");

            item.appendChild(row);
            item.appendChild(phone);
            item.appendChild(children);
            list.appendChild(item);

        });

    }

    async function loadParents() {

        errorText.textContent = "";

        const result = await request("/api/parents");

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            return;
        }

        parents = result.data.parents;

        renderSummary();
        renderList();

    }

    // ---- Actions ----

    async function createLogins() {

        errorText.textContent = "";
        progressText.textContent = "";

        const needing = parents.filter((p) => !p.has_login && p.status === "active").length;

        if (!confirm(
            "Create logins for " + needing + (needing === 1 ? " parent" : " parents") +
            "? The PINs are shown only once, so be ready to download or copy them."
        )) {
            return;
        }

        createBtn.disabled = true;
        progressText.textContent = "Creating logins. This can take a moment...";

        const result = await request("/api/parents/create-logins", "POST");

        progressText.textContent = "";

        if (!result) {
            createBtn.disabled = false;
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            createBtn.disabled = false;
            return;
        }

        if (result.data.logins.length === 0) {
            progressText.textContent = "Every parent already has a login.";
        } else {
            showResults(result.data.logins);

            progressText.textContent =
                "Created " + result.data.logins.length +
                (result.data.logins.length === 1 ? " login" : " logins") +
                ". Save the PINs below now.";
        }

        await loadParents();

    }

    async function resetPin(parent) {

        errorText.textContent = "";
        progressText.textContent = "";

        const question = parent.has_login
            ? "Reset the PIN for " + parent.parent_name + "? The old PIN will stop working."
            : "Create a PIN for " + parent.parent_name + "?";

        if (!confirm(question)) {
            return;
        }

        const result = await request("/api/parents/" + parent.parent_id + "/reset-pin", "POST");

        if (!result) {
            return;
        }

        if (!result.ok) {
            showError(result.data.message);
            return;
        }

        showResults([result.data.login]);

        progressText.textContent = "New PIN for " + parent.parent_name + ". Save it below now.";

        await loadParents();

    }

    createBtn.addEventListener("click", createLogins);
    downloadBtn.addEventListener("click", downloadCsv);
    copyBtn.addEventListener("click", copyText);

    // Each time the Parents tab opens: load the list, and clear any old PINs from the screen
    document.querySelector('[data-tab="parents"]').addEventListener("click", () => {
        hideResults();
        progressText.textContent = "";
        loadParents();
    });

})();