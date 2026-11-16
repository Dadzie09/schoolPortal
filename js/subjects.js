// SUBJECTS TAB
// Uses API_URL from script.js (loaded first)

(function () {

    const nameInput = document.getElementById("subject-name");
    const addBtn = document.getElementById("add-subject-btn");
    const checksBox = document.getElementById("class-checks");
    const errorText = document.getElementById("subject-error");
    const list = document.getElementById("subject-list");
    const emptyText = document.getElementById("empty-subjects");

    let allClasses = [];

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    function renderChecks() {

        checksBox.innerHTML = "";

        if (allClasses.length === 0) {

            const note = document.createElement("p");
            note.textContent = "No classes yet. Add your classes in the Classes tab first.";
            note.className = "text-zinc-500";
            checksBox.appendChild(note);

            return;
        }

        allClasses.forEach((c) => {

            const label = document.createElement("label");
            label.className = "flex items-center gap-2  border border-zinc-300 rounded-md px-3 py-2 bg-white hover:bg-zinc-100 cursor-pointer";

            const box = document.createElement("input");
            box.type = "checkbox";
            box.value = c.class_id;
            box.className = "w-[20px] min-w-[20px] h-[20px] accent-emerald-800";

            const text = document.createElement("span");
            text.textContent = c.class_name;

            label.appendChild(box);
            label.appendChild(text);
            checksBox.appendChild(label);

        });

    }

    function renderSubjects(subjects) {

        list.innerHTML = "";

        emptyText.classList.toggle("hidden", subjects.length > 0);

        const classNames = {};
        allClasses.forEach((c) => { classNames[c.class_id] = c.class_name; });

        subjects.forEach((s) => {

            const item = document.createElement("li");
            item.className = "border rounded p-3 mb-2 bg-white";

            const row = document.createElement("div");
            row.className = "flex items-center justify-between";

            const name = document.createElement("span");
            name.textContent = s.subject_name;
            name.className = "font-semibold";

            const deleteBtn = document.createElement("button");
            deleteBtn.type = "button";
            deleteBtn.textContent = "Delete";
            deleteBtn.className = "border rounded py-1 px-3 hover:bg-zinc-200 bg-white font-bold text-emerald-800";
            deleteBtn.addEventListener("click", () => deleteSubject(s.subject_id, s.subject_name));

            row.appendChild(name);
            row.appendChild(deleteBtn);

            const classesLine = document.createElement("p");
            classesLine.className = "text-zinc-500";
            classesLine.textContent = "Classes: " + (
                s.class_ids.map((id) => classNames[id]).filter(Boolean).join(", ") || "none"
            );

            item.appendChild(row);
            item.appendChild(classesLine);
            list.appendChild(item);

        });

    }

    async function loadAll() {

        errorText.textContent = "";

        try {
            const [classesResponse, subjectsResponse] = await Promise.all([
                fetch(API_URL + "/api/classes", { headers: authHeaders() }),
                fetch(API_URL + "/api/subjects", { headers: authHeaders() })
            ]);

            const classesData = await classesResponse.json();
            const subjectsData = await subjectsResponse.json();

            if (!classesResponse.ok) {
                errorText.textContent = classesData.message;
                return;
            }

            if (!subjectsResponse.ok) {
                errorText.textContent = subjectsData.message;
                return;
            }

            allClasses = classesData.classes;

            renderChecks();
            renderSubjects(subjectsData.subjects);

        } catch (error) {
            errorText.textContent = "Cannot reach the server. Is it running?";
        }

    }

    async function addSubject() {

        const name = nameInput.value.trim();

        const classIds = Array.from(checksBox.querySelectorAll("input:checked"))
            .map((box) => Number(box.value));

        errorText.textContent = "";

        if (!name) {
            errorText.textContent = "Enter a subject name.";
            return;
        }

        if (classIds.length === 0) {
            errorText.textContent = "Pick at least one class.";
            return;
        }

        addBtn.disabled = true;

        try {
            const response = await fetch(API_URL + "/api/subjects", {
                method: "POST",
                headers: authHeaders(),
                body: JSON.stringify({ name: name, classIds: classIds })
            });

            const data = await response.json();

            if (!response.ok) {
                errorText.textContent = data.message;
                return;
            }

            nameInput.value = "";
            await loadAll();

        } catch (error) {
            errorText.textContent = "Cannot reach the server. Is it running?";
        } finally {
            addBtn.disabled = false;
        }

    }

    async function deleteSubject(id, name) {

        if (!confirm("Delete " + name + "?")) {
            return;
        }

        errorText.textContent = "";

        try {
            const response = await fetch(API_URL + "/api/subjects/" + id, {
                method: "DELETE",
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                errorText.textContent = data.message;
                return;
            }

            await loadAll();

        } catch (error) {
            errorText.textContent = "Cannot reach the server. Is it running?";
        }

    }

    addBtn.addEventListener("click", addSubject);

    nameInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            addSubject();
        }
    });

    // Load classes and subjects each time the Subjects tab is opened
    document.querySelector('[data-tab="subjects"]').addEventListener("click", loadAll);

})();