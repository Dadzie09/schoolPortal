// TERMS TAB
// Uses API_URL from script.js (loaded first)

(function () {

    const yearInput = document.getElementById("term-year");
    const numberSelect = document.getElementById("term-number");
    const addBtn = document.getElementById("add-term-btn");
    const errorText = document.getElementById("term-error");
    const list = document.getElementById("terms-list");
    const emptyText = document.getElementById("empty-terms");

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    // Sends a request and shows any error message. Returns true when it worked.
    async function send(path, method, body) {

        errorText.textContent = "";

        try {
            const response = await fetch(API_URL + path, {
                method: method,
                headers: authHeaders(),
                body: body ? JSON.stringify(body) : undefined
            });

            const data = await response.json();

            if (!response.ok) {
                errorText.textContent = data.message;
                return false;
            }

            return true;

        } catch (error) {
            errorText.textContent = "Cannot reach the server. Is it running?";
            return false;
        }

    }

    function renderTerms(terms) {

        list.innerHTML = "";

        emptyText.classList.toggle("hidden", terms.length > 0);

        terms.forEach((t) => {

            const item = document.createElement("li");
            item.className = "flex items-center justify-between border rounded p-3 mb-2 bg-white";

            const label = document.createElement("div");
            label.className = "flex items-center gap-2";

            const name = document.createElement("span");
            name.className = "font-semibold";
            name.textContent = t.academic_year + ", Term " + t.term_number;
            label.appendChild(name);

            if (t.is_current) {
                const badge = document.createElement("span");
                badge.className = "bg-green-300 text-black font-bold py-0.5 px-1 rounded text-sm";
                badge.textContent = "CURRENT";
                label.appendChild(badge);
            }

            const buttons = document.createElement("div");
            buttons.className = "flex gap-2";

            if (!t.is_current) {
                const currentBtn = document.createElement("button");
                currentBtn.type = "button";
                currentBtn.textContent = "Make current";
                currentBtn.className = "border rounded py-1 px-3 hover:bg-zinc-200 bg-white font-bold text-emerald-800";
                currentBtn.addEventListener("click", () => makeCurrent(t.term_id));
                buttons.appendChild(currentBtn);
            }

            const deleteBtn = document.createElement("button");
            deleteBtn.type = "button";
            deleteBtn.textContent = "Delete";
            deleteBtn.className = "border rounded py-1 px-3 hover:bg-zinc-200 bg-white font-bold text-emerald-800";
            deleteBtn.addEventListener("click", () => deleteTerm(t));
            buttons.appendChild(deleteBtn);

            item.appendChild(label);
            item.appendChild(buttons);
            list.appendChild(item);

        });

    }

    async function loadTerms() {

        errorText.textContent = "";

        try {
            const response = await fetch(API_URL + "/api/terms", {
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                errorText.textContent = data.message;
                return;
            }

            renderTerms(data.terms);

        } catch (error) {
            errorText.textContent = "Cannot reach the server. Is it running?";
        }

    }

    async function addTerm() {

        const year = yearInput.value.trim();

        if (!year) {
            errorText.textContent = "Enter the academic year, like 2026/2027.";
            return;
        }

        addBtn.disabled = true;

        const ok = await send("/api/terms", "POST", {
            year: year,
            number: Number(numberSelect.value)
        });

        addBtn.disabled = false;

        if (ok) {
            yearInput.value = "";
            await loadTerms();
        }

    }

    async function makeCurrent(id) {

        const ok = await send("/api/terms/" + id + "/current", "POST");

        if (ok) {
            await loadTerms();
        }

    }

    async function deleteTerm(term) {

        if (!confirm("Delete " + term.academic_year + ", Term " + term.term_number + "?")) {
            return;
        }

        const ok = await send("/api/terms/" + term.term_id, "DELETE");

        if (ok) {
            await loadTerms();
        }

    }

    addBtn.addEventListener("click", addTerm);

    yearInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            addTerm();
        }
    });

    // Load the terms each time the Terms tab is opened
    document.querySelector('[data-tab="terms"]').addEventListener("click", loadTerms);

})();