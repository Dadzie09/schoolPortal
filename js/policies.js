// POLICIES
// Admins edit them in the Policies tab. Teachers and parents read the ones meant for them.
// Uses API_URL from script.js (loaded first).

(function () {

    const termsBox = document.getElementById("policy-terms");
    const feesInput = document.getElementById("policy-fees");
    const resultsInput = document.getElementById("policy-results");
    const privacyInput = document.getElementById("policy-privacy");
    const staffInput = document.getElementById("policy-staff");
    const saveBtn = document.getElementById("save-policies-btn");
    const restoreBtn = document.getElementById("restore-policies-btn");
    const errorText = document.getElementById("policy-error");
    const successText = document.getElementById("policy-success");
    const teacherHost = document.getElementById("teacher-policies");
    const parentHost = document.getElementById("parent-policies");

    let defaults = null;   // the starter wording, from the server

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    // The colours are set in the HTML. These only change the text.
    function showError(message) {
        successText.textContent = "";
        errorText.textContent = message;
    }

    function showSuccess(message) {
        errorText.textContent = "";
        successText.textContent = message;
    }

    // Makes long text wrap inside its box instead of running past it
    function wrapLongText(element) {
        element.style.overflowWrap = "anywhere";
        element.style.wordBreak = "break-word";
        element.style.minWidth = "0";
    }

    // ---- The admin's Policies tab ----

    function showTermsPlaceholder() {

        termsBox.innerHTML = "";

        const note = document.createElement("p");
        note.className = "text-zinc-600 mt-2";
        note.textContent = "Your school's terms of use will show here once the school has accepted them.";

        termsBox.appendChild(note);

    }

    function renderAcceptedTerms(terms) {

        if (!terms) {
            showTermsPlaceholder();
            return;
        }

        termsBox.innerHTML = "";

        const meta = document.createElement("p");
        meta.className = "text-zinc-600 mt-2 mb-3 text-sm";

        const dateStr = terms.acceptedAt
            ? new Date(terms.acceptedAt).toLocaleDateString()
            : "";

        meta.textContent =
            "Version " + terms.version +
            (dateStr ? ", accepted on " + dateStr : "") +
            (terms.acceptedBy ? " by " + terms.acceptedBy : "") + ".";

        termsBox.appendChild(meta);

        terms.text.split(/\n\s*\n/).forEach((paragraph) => {

            const line = document.createElement("p");
            line.className = "mt-2";
            line.textContent = paragraph.trim();
            line.style.whiteSpace = "pre-wrap";
            wrapLongText(line);

            termsBox.appendChild(line);

        });

    }

    async function loadAdmin() {

        errorText.textContent = "";
        successText.textContent = "";

        showTermsPlaceholder();

        try {
            const response = await fetch(API_URL + "/api/policies", { headers: authHeaders() });
            const data = await response.json();

            if (!response.ok) {
                showError(data.message);
                return;
            }

            defaults = data.defaults;

            renderAcceptedTerms(data.acceptedTerms);

            feesInput.value = data.policies.fees;
            resultsInput.value = data.policies.results;
            privacyInput.value = data.policies.privacy;
            staffInput.value = data.policies.staff;

        } catch (error) {
            showError("Cannot reach the server. Is it running?");
        }

    }

    async function savePolicies() {

        errorText.textContent = "";
        successText.textContent = "";

        saveBtn.disabled = true;

        try {
            const response = await fetch(API_URL + "/api/policies", {
                method: "PUT",
                headers: authHeaders(),
                body: JSON.stringify({
                    fees: feesInput.value,
                    results: resultsInput.value,
                    privacy: privacyInput.value,
                    staff: staffInput.value
                })
            });

            const data = await response.json();

            if (!response.ok) {
                showError(data.message);
                return;
            }

            showSuccess("Policies saved.");

        } catch (error) {
            showError("Cannot reach the server. Is it running?");
        } finally {
            saveBtn.disabled = false;
        }

    }

    function restoreStarter() {

        errorText.textContent = "";
        successText.textContent = "";

        if (!defaults) {
            showError("The starter wording could not be loaded. Refresh the page and try again.");
            return;
        }

        if (!confirm("Replace all four policies with the starter wording? Your changes in these boxes will be lost.")) {
            return;
        }

        feesInput.value = defaults.fees;
        resultsInput.value = defaults.results;
        privacyInput.value = defaults.privacy;
        staffInput.value = defaults.staff;

        showSuccess("Starter wording restored. Click Save policies to keep it.");

    }

    // ---- What teachers and parents read ----

    function renderView(host, policies) {

        host.innerHTML = "";

        if (policies.length === 0) {
            return;
        }

        const heading = document.createElement("h2");
        heading.className = "text-lg font-semibold mt-6 mb-2";
        heading.textContent = "School policies";
        host.appendChild(heading);

        policies.forEach((p) => {

            const details = document.createElement("details");
            details.className = "py-3 px-4 mb-2 border rounded-lg bg-white";
            details.style.overflow = "hidden";

            const summary = document.createElement("summary");
            summary.className = "font-semibold";
            summary.textContent = p.title;
            details.appendChild(summary);

            // Blank lines start a new paragraph
            p.text.split(/\n\s*\n/).forEach((paragraph) => {

                const line = document.createElement("p");
                line.className = "mt-2";
                line.textContent = paragraph.trim();
                line.style.whiteSpace = "pre-wrap";
                wrapLongText(line);

                details.appendChild(line);

            });

            host.appendChild(details);

        });

    }

    // script.js calls this after a teacher or parent signs in
    async function loadPolicies() {

        let host = null;

        if (!teacherScreen.classList.contains("hidden")) {
            host = teacherHost;
        } else if (!parentScreen.classList.contains("hidden")) {
            host = parentHost;
        }

        if (!host) {
            return;
        }

        try {
            const response = await fetch(API_URL + "/api/policies/view", { headers: authHeaders() });
            const data = await response.json();

            if (response.ok) {
                renderView(host, data.policies);
            }

        } catch (error) {
            // The policies are not essential: stay quiet if the server cannot be reached
        }

    }

    window.loadPolicies = loadPolicies;

    saveBtn.addEventListener("click", savePolicies);
    restoreBtn.addEventListener("click", restoreStarter);

    // Load the policies each time the Policies tab is opened
    document.querySelector('[data-tab="policies"]').addEventListener("click", loadAdmin);

})();