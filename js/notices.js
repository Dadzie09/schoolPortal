// ANNOUNCEMENTS
// Admins post from the Announcements tab.
// Teachers and parents only see the notices meant for them.
// Uses API_URL from script.js (loaded first).

(function () {

    const titleInput = document.getElementById("notice-title");
    const bodyInput = document.getElementById("notice-body");
    const audienceSelect = document.getElementById("notice-audience");
    const classSelect = document.getElementById("notice-class");
    const postBtn = document.getElementById("post-notice-btn");
    const errorText = document.getElementById("notice-error");
    const successText = document.getElementById("notice-success");
    const list = document.getElementById("notice-list");
    const emptyText = document.getElementById("empty-notice");
    const teacherHost = document.getElementById("teacher-notices");
    const parentHost = document.getElementById("parent-notices");

    const audienceLabel = {
        everyone: "Everyone",
        parents: "Parents only",
        teachers: "Teachers only"
    };

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    function showError(message) {
        successText.textContent = "";
        errorText.textContent = message;
    }

    function showSuccess(message) {
        errorText.textContent = "";
        successText.textContent = message;
    }

    function formatWhen(value) {
        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "";
        }

        return date.toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short"
        });
    }

    // Makes long text wrap inside its box instead of running past it
function wrapLongText(element) {
    element.style.overflowWrap = "anywhere";
    element.style.wordBreak = "break-word";
    element.style.minWidth = "0";
}

// textContent, not innerHTML, so a notice cannot inject HTML
function fillCard(item, notice, withDelete) {
    item.className = "border rounded p-3 mb-2 bg-white";

    // Keep everything inside the card, even a very long word
    item.style.overflow = "hidden";
    item.style.minWidth = "0";

    const heading = document.createElement("p");
    heading.className = "font-semibold";
    heading.textContent = notice.title;
    wrapLongText(heading);

    const message = document.createElement("p");
    message.className = "mt-1";
    message.textContent = notice.body;
    wrapLongText(message);
    message.style.whiteSpace = "pre-wrap";   // keeps the line breaks the admin typed

    const meta = document.createElement("p");
    meta.className = "mt-2 text-sm text-zinc-600";

    const who = audienceLabel[notice.audience] || notice.audience;
    const where = notice.class_name || "Whole school";
    meta.textContent = where + " · " + who + " · " + formatWhen(notice.created_at);
    wrapLongText(meta);

    item.appendChild(heading);
    item.appendChild(message);
    item.appendChild(meta);

    if (withDelete) {
        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.textContent = "Delete";
        deleteBtn.className = "mt-3 border rounded py-1 px-3 hover:bg-zinc-200 bg-white font-bold text-emerald-800";
        deleteBtn.addEventListener("click", () => deleteNotice(notice.announcement_id, notice.title));
        item.appendChild(deleteBtn);
    }
}

    function renderAdmin(notices) {
        list.innerHTML = "";
        emptyText.classList.toggle("hidden", notices.length > 0);

        notices.forEach((notice) => {
            const item = document.createElement("li");
            fillCard(item, notice, true);
            list.appendChild(item);
        });
    }

    function ensureFeed(host) {
        if (host.querySelector("ul")) {
            return {
                list: host.querySelector("ul"),
                empty: host.querySelector("p")
            };
        }

        host.innerHTML = "";

        const heading = document.createElement("h2");
        heading.className = "text-lg font-semibold mb-2";
        heading.textContent = "School notices";

        const empty = document.createElement("p");
        empty.className = "text-zinc-600";
        empty.textContent = "No school notices right now.";

        const feed = document.createElement("ul");
        feed.className = "list-none p-0 mt-3";

        host.appendChild(heading);
        host.appendChild(empty);
        host.appendChild(feed);

        return { list: feed, empty: empty };
    }

    function renderFeed(host, notices) {
        const feed = ensureFeed(host);

        feed.list.innerHTML = "";
        feed.empty.classList.toggle("hidden", notices.length > 0);

        notices.forEach((notice) => {
            const item = document.createElement("li");
            fillCard(item, notice, false);
            feed.list.appendChild(item);
        });
    }

    async function loadNotices() {
        try {
            const response = await fetch(API_URL + "/api/notices", {
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                return;
            }

            if (!dashboardScreen.classList.contains("hidden")) {
                renderAdmin(data.notices);
            }

            if (!teacherScreen.classList.contains("hidden")) {
                renderFeed(teacherHost, data.notices);
            }

            if (!parentScreen.classList.contains("hidden")) {
                renderFeed(parentHost, data.notices);
            }

        } catch (error) {
            if (!dashboardScreen.classList.contains("hidden")) {
                showError("Cannot reach the server. Is it running?");
            }
        }
    }

    async function loadClasses() {
        classSelect.innerHTML = "";

        const wholeSchool = document.createElement("option");
        wholeSchool.value = "";
        wholeSchool.textContent = "Whole school";
        classSelect.appendChild(wholeSchool);

        try {
            const response = await fetch(API_URL + "/api/classes", {
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                return;
            }

            data.classes.forEach((c) => {
                const option = document.createElement("option");
                option.value = c.class_id;
                option.textContent = c.class_name;
                classSelect.appendChild(option);
            });

        } catch (error) {
            showError("Cannot reach the server. Is it running?");
        }
    }

    async function postNotice() {
        const title = titleInput.value.trim();
        const message = bodyInput.value.trim();

        errorText.textContent = "";
        successText.textContent = "";

        if (!title) {
            showError("Enter a title.");
            return;
        }

        if (!message) {
            showError("Enter a message.");
            return;
        }

        postBtn.disabled = true;

        try {
            const response = await fetch(API_URL + "/api/notices", {
                method: "POST",
                headers: authHeaders(),
                body: JSON.stringify({
                    title: title,
                    body: message,
                    audience: audienceSelect.value,
                    classId: classSelect.value || null
                })
            });

            const data = await response.json();

            if (!response.ok) {
                showError(data.message);
                return;
            }

            titleInput.value = "";
            bodyInput.value = "";
            audienceSelect.value = "everyone";
            classSelect.value = "";
            showSuccess("Announcement posted.");
            await loadNotices();

        } catch (error) {
            showError("Cannot reach the server. Is it running?");
        } finally {
            postBtn.disabled = false;
        }
    }

    async function deleteNotice(id, title) {
        if (!confirm("Delete \"" + title + "\"?")) {
            return;
        }

        errorText.textContent = "";
        successText.textContent = "";

        try {
            const response = await fetch(API_URL + "/api/notices/" + id, {
                method: "DELETE",
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                showError(data.message);
                return;
            }

            showSuccess("Announcement deleted.");
            await loadNotices();

        } catch (error) {
            showError("Cannot reach the server. Is it running?");
        }
    }

    postBtn.addEventListener("click", postNotice);

    document.querySelector('[data-tab="announcements"]').addEventListener("click", () => {
        errorText.textContent = "";
        successText.textContent = "";
        loadClasses();
        loadNotices();
    });

    // script.js calls this after a teacher or parent signs in
    window.loadNotices = loadNotices;

})();
