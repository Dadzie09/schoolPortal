// CLASSES TAB
// Uses API_URL from script.js (loaded first)

(function () {

    const nameInput = document.getElementById("class-name");
    const addBtn = document.getElementById("add-class-btn");
    const errorText = document.getElementById("class-error");
    const list = document.getElementById("class-list");
    const emptyText = document.getElementById("empty-message");

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    function renderClasses(classes) {

        list.innerHTML = "";

        emptyText.classList.toggle("hidden", classes.length > 0);

        classes.forEach((c) => {

            const item = document.createElement("li");
            item.className = "flex items-center justify-between border rounded p-3 mb-2 bg-white";

            const name = document.createElement("span");
            name.textContent = c.class_name;
            name.className = "font-semibold";

            const deleteBtn = document.createElement("button");
            deleteBtn.type = "button";
            deleteBtn.textContent = "Delete";
            deleteBtn.className = "border rounded py-1 px-3 hover:bg-zinc-200 bg-white font-bold text-emerald-800";
            deleteBtn.addEventListener("click", () => deleteClass(c.class_id, c.class_name));

            item.appendChild(name);
            item.appendChild(deleteBtn);
            list.appendChild(item);

        });

    }

    async function loadClasses() {

        errorText.textContent = "";

        try {
            const response = await fetch(API_URL + "/api/classes", {
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                errorText.textContent = data.message;
                return;
            }

            renderClasses(data.classes);

        } catch (error) {
            errorText.textContent = "Cannot reach the server. Is it running?";
        }

    }

    async function addClass() {

        const name = nameInput.value.trim();

        errorText.textContent = "";

        if (!name) {
            errorText.textContent = "Enter a class name.";
            return;
        }

        addBtn.disabled = true;

        try {
            const response = await fetch(API_URL + "/api/classes", {
                method: "POST",
                headers: authHeaders(),
                body: JSON.stringify({ name: name })
            });

            const data = await response.json();

            if (!response.ok) {
                errorText.textContent = data.message;
                return;
            }

            nameInput.value = "";
            await loadClasses();

        } catch (error) {
            errorText.textContent = "Cannot reach the server. Is it running?";
        } finally {
            addBtn.disabled = false;
        }

    }

    async function deleteClass(id, name) {

        if (!confirm("Delete " + name + "?")) {
            return;
        }

        errorText.textContent = "";

        try {
            const response = await fetch(API_URL + "/api/classes/" + id, {
                method: "DELETE",
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                errorText.textContent = data.message;
                return;
            }

            await loadClasses();

        } catch (error) {
            errorText.textContent = "Cannot reach the server. Is it running?";
        }

    }

    addBtn.addEventListener("click", addClass);

    nameInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            addClass();
        }
    });

    // Load the classes each time the Classes tab is opened
    document.querySelector('[data-tab="classes"]').addEventListener("click", loadClasses);

})();