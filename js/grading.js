// GRADING TAB
// Uses API_URL from script.js (loaded first)

(function () {

    const maxClassInput = document.getElementById("max-class");
    const maxExamInput = document.getElementById("max-exam");
    const totalText = document.getElementById("grading-total");
    const bandRows = document.getElementById("band-rows");
    const addBandBtn = document.getElementById("add-band-btn");
    const saveBtn = document.getElementById("save-grading-btn");
    const errorText = document.getElementById("grading-error");
    const successText = document.getElementById("grading-success");
    const presetLetters = document.getElementById("preset-letters");
    const presetNumbers = document.getElementById("preset-numbers");
    const testClass = document.getElementById("test-class");
    const testExam = document.getElementById("test-exam");
    const testResult = document.getElementById("test-result");

    const inputClass = "border rounded p-2 focus:outline focus:outline-2 focus:outline-emerald-800 focus:outline-offset-2 focus:border-emerald-800";

    // Starting points. The school can change anything after choosing one.
    const LETTERS = [
        { from: 80, grade: "A", remark: "Excellent" },
        { from: 70, grade: "B", remark: "Very good" },
        { from: 60, grade: "C", remark: "Good" },
        { from: 50, grade: "D", remark: "Fair" },
        { from: 40, grade: "E", remark: "Pass" },
        { from: 0, grade: "F", remark: "Fail" }
    ];

    const NUMBERS = [
        { from: 80, grade: "1", remark: "Highest" },
        { from: 70, grade: "2", remark: "Higher" },
        { from: 65, grade: "3", remark: "High" },
        { from: 60, grade: "4", remark: "High average" },
        { from: 55, grade: "5", remark: "Average" },
        { from: 50, grade: "6", remark: "Low average" },
        { from: 40, grade: "7", remark: "Low" },
        { from: 35, grade: "8", remark: "Lower" },
        { from: 0, grade: "9", remark: "Lowest" }
    ];

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    function makeInput(type, placeholder, value, field) {

        const input = document.createElement("input");
        input.type = type;
        input.placeholder = placeholder;
        input.value = value === undefined ? "" : value;
        input.dataset.field = field;
        input.className = inputClass;
        input.setAttribute("aria-label", placeholder);
        input.addEventListener("input", updateTest);

        return input;

    }

    function createRow(band) {

        const row = document.createElement("div");
        row.style.display = "flex";
        row.style.gap = "8px";
        row.style.marginBottom = "8px";
        row.style.alignItems = "center";

        const from = makeInput("number", "From", band.from, "from");
        from.style.width = "90px";
        from.min = 0;
        from.max = 100;
        from.step = "any";

        const grade = makeInput("text", "Grade", band.grade, "grade");
        grade.style.width = "90px";
        grade.maxLength = 20;

        const remark = makeInput("text", "Remark", band.remark, "remark");
        remark.style.flex = "1";
        remark.style.minWidth = "0";
        remark.maxLength = 150;

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.textContent = "Remove";
        removeBtn.className = "border rounded py-1 px-3 hover:bg-zinc-200 bg-white font-bold text-emerald-800";
        removeBtn.addEventListener("click", () => {
            row.remove();
            updateTest();
        });

        row.appendChild(from);
        row.appendChild(grade);
        row.appendChild(remark);
        row.appendChild(removeBtn);

        return row;

    }

    function renderBands(bands) {

        bandRows.innerHTML = "";

        bands.forEach((band) => {
            bandRows.appendChild(createRow(band));
        });

    }

    function readRows() {

        return Array.from(bandRows.children).map((row) => ({
            fromText: row.querySelector('[data-field="from"]').value.trim(),
            grade: row.querySelector('[data-field="grade"]').value.trim(),
            remark: row.querySelector('[data-field="remark"]').value.trim()
        }));

    }

    function usePreset(preset) {

        if (bandRows.children.length > 0 && !confirm("Replace your current grade bands?")) {
            return;
        }

        renderBands(preset);
        updateTest();

    }

    // Shows live instructions about the class score and exam score.
    // Returns true only when both are valid and add up to exactly 100.
    function checkMaxes() {

        if (!totalText) {
            return false;
        }

        const classText = maxClassInput.value.trim();
        const examText = maxExamInput.value.trim();

        function show(message, color) {
            totalText.textContent = message;
            totalText.className = color + " text-xl";
        }

        if (classText === "" || examText === "") {
            show("Enter both scores. Together they must add up to 100.", "text-zinc-500");
            return false;
        }

        const c = Number(classText);
        const e = Number(examText);

        if (!Number.isInteger(c) || !Number.isInteger(e) || c < 1 || c > 99 || e < 1 || e > 99) {
            show("Use whole numbers from 1 to 99.", "text-red-600");
            return false;
        }

        const sum = c + e;

        if (sum > 100) {
            show(
                "Class score " + c + " + exam score " + e + " = " + sum +
                ". That is " + (sum - 100) + " more than 100. Reduce one of them.",
                "text-red-600"
            );
            return false;
        }

        if (sum < 100) {
            show(
                "Class score " + c + " + exam score " + e + " = " + sum +
                ". You need " + (100 - sum) + " more to reach 100.",
                "text-red-600"
            );
            return false;
        }

        show("Class score " + c + " + exam score " + e + " = 100. Good.", "text-emerald-800");
        return true;

    }

    // "Try it": works out a grade from what is on screen, before saving
    function updateTest() {

        const maxesOk = checkMaxes();

        const classText = testClass.value.trim();
        const examText = testExam.value.trim();

        if (classText === "" && examText === "") {
            testResult.textContent = "";
            return;
        }

        if (!maxesOk) {
            testResult.textContent = "Fix the class and exam scores above first. They must add up to 100.";
            return;
        }

        const classScore = Number(classText || 0);
        const examScore = Number(examText || 0);

        if (classScore > Number(maxClassInput.value)) {
            testResult.textContent = "The class score cannot be more than " + maxClassInput.value + ".";
            return;
        }

        if (examScore > Number(maxExamInput.value)) {
            testResult.textContent = "The exam score cannot be more than " + maxExamInput.value + ".";
            return;
        }

        const total = Math.round((classScore + examScore) * 100) / 100;

        const bands = readRows()
            .filter((r) => r.fromText !== "" && !Number.isNaN(Number(r.fromText)) && r.grade)
            .map((r) => ({ from: Number(r.fromText), grade: r.grade, remark: r.remark }))
            .sort((a, b) => b.from - a.from);

        const match = bands.find((b) => total >= b.from);

        if (!match) {
            testResult.textContent = "Total " + total + " out of 100. Add grade bands to see the grade.";
            return;
        }

        testResult.textContent =
            "Total " + total + " out of 100. Grade " + match.grade +
            (match.remark ? " (" + match.remark + ")" : "") + ".";

    }

    async function loadGrading() {

        errorText.textContent = "";
        successText.textContent = "";

        try {
            const response = await fetch(API_URL + "/api/grading", {
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                errorText.textContent = data.message;
                return;
            }

            maxClassInput.value = data.maxClass;
            maxExamInput.value = data.maxExam;

            renderBands(data.bands);
            updateTest();

        } catch (error) {
            errorText.textContent = "Cannot reach the server. Is it running?";
        }

    }

    async function saveGrading() {

        errorText.textContent = "";
        successText.textContent = "";

        const maxClass = Number(maxClassInput.value);
        const maxExam = Number(maxExamInput.value);

        if (maxClassInput.value === "" || maxExamInput.value === "" ||
            !Number.isInteger(maxClass) || !Number.isInteger(maxExam) ||
            maxClass < 1 || maxClass > 99 || maxExam < 1 || maxExam > 99) {
            errorText.textContent = "Class score and exam score must be whole numbers from 1 to 99.";
            return;
        }

        if (maxClass + maxExam !== 100) {
            errorText.textContent =
                "Class score and exam score must add up to 100. Right now they add up to " + (maxClass + maxExam) + ".";
            return;
        }

        const rows = readRows();

        if (rows.length === 0) {
            errorText.textContent = "Add at least one grade band.";
            return;
        }

        const bands = [];

        for (const r of rows) {

            if (r.fromText === "" || Number.isNaN(Number(r.fromText))) {
                errorText.textContent = "Fill in a From score for every band.";
                return;
            }

            if (!r.grade) {
                errorText.textContent = "Fill in a Grade for every band.";
                return;
            }

            bands.push({ from: Number(r.fromText), grade: r.grade, remark: r.remark });

        }

        saveBtn.disabled = true;

        try {
            const response = await fetch(API_URL + "/api/grading", {
                method: "PUT",
                headers: authHeaders(),
                body: JSON.stringify({ maxClass: maxClass, maxExam: maxExam, bands: bands })
            });

            const data = await response.json();

            if (!response.ok) {
                errorText.textContent = data.message;
                return;
            }

            // Show the bands in the order they are stored
            await loadGrading();
            successText.textContent = "Grading saved.";

        } catch (error) {
            errorText.textContent = "Cannot reach the server. Is it running?";
        } finally {
            saveBtn.disabled = false;
        }

    }

    addBandBtn.addEventListener("click", () => {
        bandRows.appendChild(createRow({}));
    });

    presetLetters.addEventListener("click", () => usePreset(LETTERS));
    presetNumbers.addEventListener("click", () => usePreset(NUMBERS));

    saveBtn.addEventListener("click", saveGrading);

    [testClass, testExam, maxClassInput, maxExamInput].forEach((input) => {
        input.addEventListener("input", updateTest);
    });

    // Load the settings each time the Grading tab is opened
    document.querySelector('[data-tab="grading"]').addEventListener("click", loadGrading);

})();