// PLATFORM OWNER SCREEN AND TERMS OF USE ACCEPTANCE
(function () {

    //Terms acceptance screen (shown to school admins when a new version is out) ----

    const termsSchool = document.getElementById("terms-school");
    const termsBody = document.getElementById("terms-body");
    const termsCheck = document.getElementById("terms-check");
    const termsAcceptBtn = document.getElementById("terms-accept-btn");
    const termsError = document.getElementById("terms-error");

    // Platform owner screen

    const schoolCount = document.getElementById("school-count");
    const schoolList = document.getElementById("school-list");
    const schoolError = document.getElementById("school-error");
    const schoolNote = document.getElementById("school-note");

    const schoolNameInput = document.getElementById("school-name");
    const schoolSlugInput = document.getElementById("school-slug");
    const adminNameInput = document.getElementById("school-admin-name");
    const adminEmailInput = document.getElementById("school-admin-email");
    const adminPasswordInput = document.getElementById("school-admin-password");
    const createSchoolBtn = document.getElementById("create-school-btn");
    const schoolAddError = document.getElementById("school-add-error");
    const schoolAddSuccess = document.getElementById("school-add-success");

    const termsVersion = document.getElementById("terms-version");
    const termsText = document.getElementById("terms-text");
    const saveTermsBtn = document.getElementById("save-terms-btn");
    const termsSaveError = document.getElementById("terms-save-error");
    const termsSaveSuccess = document.getElementById("terms-save-success");

    let pendingUser = null;
    let slugTouched = false;

    function authHeaders() {
        return {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + sessionStorage.getItem("token")
        };
    }

    function wrapLongText(element) {
        element.style.overflowWrap = "anywhere";
        element.style.wordBreak = "break-word";
        element.style.minWidth = "0";
    }

    function schoolLinkFor(slug) {
        return window.location.origin !== "null"
            ? window.location.origin + window.location.pathname + "?school=" + encodeURIComponent(slug)
            : window.location.href.split("?")[0] + "?school=" + encodeURIComponent(slug);
    }

    function toSlug(value) {
        return value
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 50);
    }

    // TERMS ACCEPTANCE SCREEN (FOR SCHOOL ADMINS)
    function loadTermsScreen(user, terms) {

        pendingUser = user;

        termsError.textContent = "";
        termsCheck.checked = false;

        if (termsSchool) {
            termsSchool.textContent = schoolName || "your school";
        }

        termsBody.innerHTML = "";

        const versionNote = document.createElement("p");
        versionNote.className = "text-zinc-500 text-sm mb-3";
        versionNote.textContent = "Version " + terms.version;
        termsBody.appendChild(versionNote);

        terms.text.split(/\n\s*\n/).forEach((paragraph) => {

            const p = document.createElement("p");
            p.className = "mb-3";
            p.textContent = paragraph.trim();
            p.style.whiteSpace = "pre-wrap";
            wrapLongText(p);

            termsBody.appendChild(p);

        });

    }

    async function acceptTerms() {

        termsError.textContent = "";

        if (!termsCheck.checked) {
            termsError.textContent = "Tick the box to confirm that you accept these terms for the school.";
            return;
        }

        termsAcceptBtn.disabled = true;
        termsAcceptBtn.textContent = "Saving...";

        try {
            const response = await fetch(API_URL + "/api/auth/accept-terms", {
                method: "POST",
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                termsError.textContent = data.message || "Could not accept the terms.";
                return;
            }

            if (pendingUser) {
                enterApp(pendingUser, null);
            }

        } catch (error) {
            termsError.textContent = "Cannot reach the server. Is it running?";
        } finally {
            termsAcceptBtn.disabled = false;
            termsAcceptBtn.textContent = "Accept and continue";
        }

    }

    if (termsAcceptBtn) {
        termsAcceptBtn.addEventListener("click", acceptTerms);
    }

    // PLATFORM OWNER SCREEN
     function makeButton(text, onClick, isDanger) {

        const button = document.createElement("button");
        button.type = "button";
        button.textContent = text;
        button.className = isDanger
            ? "border border-red-200 rounded-lg py-1.5 px-3 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold transition-colors"
            : "border border-zinc-300 rounded-lg py-1.5 px-3 bg-white hover:bg-zinc-100 text-zinc-800 text-xs font-semibold transition-colors";
        button.addEventListener("click", onClick);

        return button;

    }

    function renderSchools(schools, latestVersion) {

        schoolList.innerHTML = "";

        if (schools.length === 0) {
            schoolCount.textContent = "No schools yet. Add the first school below.";
            return;
        }

        const activeCount = schools.filter((s) => s.status === "active").length;

        schoolCount.textContent =
            activeCount + " of " + schools.length +
            (schools.length === 1 ? " school in use." : " schools in use.");

        schools.forEach((s) => {

            const item = document.createElement("li");
            item.className = "py-3 first:pt-1";

            const details = document.createElement("details");
            details.className = "group";

            // Summary row: only school name + status badges
            const summary = document.createElement("summary");
            summary.className = "flex items-center justify-between gap-2 flex-wrap cursor-pointer list-none py-1";

            const titleRow = document.createElement("div");
            titleRow.className = "flex items-center gap-2 flex-wrap";

            const name = document.createElement("span");
            name.className = "font-bold text-base text-zinc-900";
            name.textContent = s.school_name;
            titleRow.appendChild(name);

            const badge = document.createElement("span");
            if (s.status === "active") {
                badge.className = "bg-emerald-100 text-emerald-800 font-semibold py-0.5 px-2.5 rounded-full text-xs";
                badge.textContent = "Active";
            } else {
                badge.className = "bg-red-100 text-red-800 font-semibold py-0.5 px-2.5 rounded-full text-xs";
                badge.textContent = "Switched off";
            }
            titleRow.appendChild(badge);

            const clsBadge = document.createElement("span");
            if (s.classroom_enabled) {
                clsBadge.className = "bg-amber-100 text-amber-800 font-semibold py-0.5 px-2.5 rounded-full text-xs";
                clsBadge.textContent = "Classroom: ON";
            } else {
                clsBadge.className = "bg-zinc-100 text-zinc-600 font-semibold py-0.5 px-2.5 rounded-full text-xs";
                clsBadge.textContent = "Classroom: OFF";
            }
            titleRow.appendChild(clsBadge);

            // Code + Admin email
            const codeLine = document.createElement("p");
            codeLine.className = "text-sm text-zinc-600";
            codeLine.textContent =
                "Code: " + s.school_slug +
                (s.admin_email ? " · Admin: " + s.admin_email : "") +
                (s.teachers || s.students
                    ? " · " + s.teachers + (s.teachers === 1 ? " teacher, " : " teachers, ") +
                      s.students + (s.students === 1 ? " student" : " students")
                    : "");

            // Terms acceptance status
            const termsLine = document.createElement("p");
            termsLine.className = "text-sm text-zinc-600 mt-0.5";

            if (s.accepted_version) {
                const dateStr = s.accepted_at
                    ? new Date(s.accepted_at).toLocaleDateString()
                    : "";
                termsLine.textContent =
                    "Terms v" + s.accepted_version + " accepted" +
                    (s.accepted_by_name ? " by " + s.accepted_by_name : "") +
                    (dateStr ? " on " + dateStr : "") +
                    (latestVersion && String(s.accepted_version) !== String(latestVersion)
                        ? " (latest is v" + latestVersion + ")"
                        : "");
            } else if (latestVersion) {
                termsLine.textContent = "Terms v" + latestVersion + " not accepted yet";
            } else {
                termsLine.textContent = "Terms of use: no version published yet";
            }

            // Full link line
            const fullLink = schoolLinkFor(s.school_slug);
            const linkLine = document.createElement("p");
            linkLine.className = "text-xs text-zinc-500 mt-0.5 font-mono";
            linkLine.textContent = fullLink;
            wrapLongText(linkLine);

            // Inline box for Reset password / Change email
            const actionBox = document.createElement("div");
            actionBox.className = "hidden mt-3 p-3 bg-zinc-50 border border-zinc-200 rounded-lg";

            // Action buttons row
            const buttons = document.createElement("div");
            buttons.className = "flex flex-wrap gap-2 mt-3";

            buttons.appendChild(makeButton("Copy school link", async () => {
                schoolError.textContent = "";
                try {
                    await navigator.clipboard.writeText(fullLink);
                    schoolNote.textContent = "Copied school link for " + s.school_name + ".";
                } catch (err) {
                    schoolNote.textContent = "School link for " + s.school_name + ": " + fullLink;
                }
            }, false));

            buttons.appendChild(makeButton("Reset admin password", () => {
                openPasswordBox(s, actionBox);
            }, false));

            buttons.appendChild(makeButton("Change admin email", () => {
                openEmailBox(s, actionBox);
            }, false));

            buttons.appendChild(makeButton(
                s.status === "active" ? "Switch off" : "Switch on",
                () => toggleSchoolStatus(s),
                s.status === "active"
            ));

            buttons.appendChild(makeButton(
                s.classroom_enabled ? "Disable Classroom" : "Enable Classroom",
                () => toggleClassroom(s),
                false
            ));

            buttons.appendChild(makeButton("Delete school", () => {
                deleteSchool(s);
            }, true));

            summary.appendChild(titleRow);
            const hint = document.createElement("span");
            hint.className = "text-xs text-zinc-400 font-medium";
            hint.textContent = "Tap to view";
            summary.appendChild(hint);

            const body = document.createElement("div");
            body.className = "mt-3 pt-3 border-t border-zinc-100";
            body.appendChild(codeLine);
            body.appendChild(termsLine);
            body.appendChild(linkLine);
            body.appendChild(buttons);
            body.appendChild(actionBox);

            details.appendChild(summary);
            details.appendChild(body);
            item.appendChild(details);
            schoolList.appendChild(item);

        });

    }

    function openPasswordBox(school, host) {

        schoolError.textContent = "";
        schoolNote.textContent = "";

        host.innerHTML = "";
        host.classList.remove("hidden");

        const label = document.createElement("label");
        label.className = "block text-xs font-semibold text-zinc-800 mb-1.5";
        label.textContent = "New temporary password for " + (school.admin_email || school.school_name) + " (at least 8 characters)";

        const row = document.createElement("div");
        row.className = "flex flex-wrap gap-2 items-center";

        const input = document.createElement("input");
        input.type = "password";
        input.placeholder = "At least 8 characters";
        input.className = "flex-1 min-w-[200px] border border-zinc-300 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-800";

        const saveBtn = makeButton("Save password", async () => {
            const password = input.value;
            if (password.length < 8) {
                schoolError.textContent = "The new password must be at least 8 characters.";
                return;
            }
            saveBtn.disabled = true;
            try {
                const response = await fetch(API_URL + "/api/owner/schools/" + school.school_id + "/admin-password", {
                    method: "PATCH",
                    headers: authHeaders(),
                    body: JSON.stringify({ password })
                });
                const data = await response.json();
                if (!response.ok) {
                    schoolError.textContent = data.message || "Could not reset the password.";
                    return;
                }
                host.classList.add("hidden");
                schoolNote.textContent =
                    "New password set for " + (data.email || school.school_name) +
                    ". Give the administrator the new temporary password.";
            } catch (err) {
                schoolError.textContent = "Cannot reach the server. Is it running?";
            } finally {
                saveBtn.disabled = false;
            }
        }, false);
        saveBtn.className = "bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg py-1.5 px-3 text-xs font-semibold transition-colors";

        const cancelBtn = makeButton("Cancel", () => {
            host.classList.add("hidden");
        }, false);

        row.appendChild(input);
        row.appendChild(saveBtn);
        row.appendChild(cancelBtn);

        host.appendChild(label);
        host.appendChild(row);
        input.focus();

    }

    function openEmailBox(school, host) {

        schoolError.textContent = "";
        schoolNote.textContent = "";

        host.innerHTML = "";
        host.classList.remove("hidden");

        const label = document.createElement("label");
        label.className = "block text-xs font-semibold text-zinc-800 mb-1.5";
        label.textContent = "New administrator email for " + school.school_name;

        const row = document.createElement("div");
        row.className = "flex flex-wrap gap-2 items-center";

        const input = document.createElement("input");
        input.type = "email";
        input.value = school.admin_email || "";
        input.placeholder = "admin@school.com";
        input.className = "flex-1 min-w-[200px] border border-zinc-300 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-800";

        const saveBtn = makeButton("Save email", async () => {
            const email = input.value.trim().toLowerCase();
            if (!email.includes("@")) {
                schoolError.textContent = "Enter a valid email address.";
                return;
            }
            saveBtn.disabled = true;
            try {
                const response = await fetch(API_URL + "/api/owner/schools/" + school.school_id + "/admin-email", {
                    method: "PATCH",
                    headers: authHeaders(),
                    body: JSON.stringify({ email })
                });
                const data = await response.json();
                if (!response.ok) {
                    schoolError.textContent = data.message || "Could not update the email.";
                    return;
                }
                host.classList.add("hidden");
                await loadSchools();
                schoolNote.textContent = "Administrator email for " + school.school_name + " changed to " + email + ".";
            } catch (err) {
                schoolError.textContent = "Cannot reach the server. Is it running?";
            } finally {
                saveBtn.disabled = false;
            }
        }, false);
        saveBtn.className = "bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg py-1.5 px-3 text-xs font-semibold transition-colors";

        const cancelBtn = makeButton("Cancel", () => {
            host.classList.add("hidden");
        }, false);

        row.appendChild(input);
        row.appendChild(saveBtn);
        row.appendChild(cancelBtn);

        host.appendChild(label);
        host.appendChild(row);
        input.focus();

    }

    async function loadSchools() {

        schoolError.textContent = "";

        try {
            const response = await fetch(API_URL + "/api/owner/schools", {
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                schoolError.textContent = data.message || "Could not load the schools.";
                return;
            }

            renderSchools(data.schools, data.latestVersion);

        } catch (error) {
            schoolError.textContent = "Cannot reach the server. Is it running?";
        }

    }

    async function toggleSchoolStatus(school) {

        schoolError.textContent = "";
        schoolNote.textContent = "";

        const nextStatus = school.status === "active" ? "suspended" : "active";

        if (nextStatus === "suspended" &&
            !confirm("Switch off " + school.school_name + "? Everyone at this school will lose access straight away.")) {
            return;
        }

        try {
            const response = await fetch(API_URL + "/api/owner/schools/" + school.school_id + "/status", {
                method: "PATCH",
                headers: authHeaders(),
                body: JSON.stringify({ status: nextStatus })
            });

            const data = await response.json();

            if (!response.ok) {
                schoolError.textContent = data.message || "Could not update the school.";
                return;
            }

            await loadSchools();

            schoolNote.textContent =
                school.school_name + " is now " + (nextStatus === "active" ? "active." : "switched off.");

        } catch (error) {
            schoolError.textContent = "Cannot reach the server. Is it running?";
        }

    }

    async function toggleClassroom(school) {
        schoolError.textContent = "";
        schoolNote.textContent = "";

        const nextEnabled = !school.classroom_enabled;

        try {
            const response = await fetch(API_URL + "/api/owner/schools/" + school.school_id + "/classroom", {
                method: "PATCH",
                headers: authHeaders(),
                body: JSON.stringify({ enabled: nextEnabled })
            });

            const data = await response.json();

            if (!response.ok) {
                schoolError.textContent = data.message || "Could not update Classroom.";
                return;
            }

            await loadSchools();
            schoolNote.textContent =
                "Classroom for " + school.school_name + " is now " + (nextEnabled ? "enabled." : "disabled.");
        } catch (error) {
            schoolError.textContent = "Cannot reach the server. Is it running?";
        }
    }

    async function deleteSchool(school) {

        schoolError.textContent = "";
        schoolNote.textContent = "";

        if (!confirm("Permanently delete " + school.school_name + " and ALL of its records (students, scores, fees, attendance, staff, and notices)? This cannot be undone.")) {
            return;
        }

        try {
            const response = await fetch(API_URL + "/api/owner/schools/" + school.school_id, {
                method: "DELETE",
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                schoolError.textContent = data.message || "Could not delete the school.";
                return;
            }

            await loadSchools();

            schoolNote.textContent = school.school_name + " was deleted.";

        } catch (error) {
            schoolError.textContent = "Cannot reach the server. Is it running?";
        }

    }

    async function createSchool() {

        schoolAddError.textContent = "";
        schoolAddSuccess.textContent = "";

        const sName = schoolNameInput.value.trim();
        const slug = schoolSlugInput.value.trim().toLowerCase();
        const adminName = adminNameInput.value.trim();
        const adminEmail = adminEmailInput.value.trim().toLowerCase();
        const adminPassword = adminPasswordInput.value;

        if (!sName) {
            schoolAddError.textContent = "Enter the school name.";
            return;
        }

        if (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slug)) {
            schoolAddError.textContent =
                "The school code must be 3 to 50 characters: lowercase letters, numbers and hyphens, not starting or ending with a hyphen.";
            return;
        }

        if (!adminName) {
            schoolAddError.textContent = "Enter the administrator's name.";
            return;
        }

        if (!adminEmail.includes("@")) {
            schoolAddError.textContent = "Enter a valid email address for the administrator.";
            return;
        }

        if (adminPassword.length < 8) {
            schoolAddError.textContent = "The temporary password must be at least 8 characters.";
            return;
        }

        createSchoolBtn.disabled = true;

        try {
            const response = await fetch(API_URL + "/api/owner/schools", {
                method: "POST",
                headers: authHeaders(),
                body: JSON.stringify({
                    schoolName: sName,
                    slug: slug,
                    adminName: adminName,
                    adminEmail: adminEmail,
                    adminPassword: adminPassword
                })
            });

            const data = await response.json();

            if (!response.ok) {
                schoolAddError.textContent = data.message || "Could not add the school.";
                return;
            }

            schoolNameInput.value = "";
            schoolSlugInput.value = "";
            adminNameInput.value = "";
            adminEmailInput.value = "";
            adminPasswordInput.value = "";
            slugTouched = false;

            await loadSchools();

            schoolAddSuccess.textContent =
                sName + " added. School link: " + schoolLinkFor(slug);

        } catch (error) {
            schoolAddError.textContent = "Cannot reach the server. Is it running?";
        } finally {
            createSchoolBtn.disabled = false;
        }

    }

    async function loadOwnerTerms() {

        termsSaveError.textContent = "";

        try {
            const response = await fetch(API_URL + "/api/owner/terms", {
                headers: authHeaders()
            });

            const data = await response.json();

            if (!response.ok) {
                termsSaveError.textContent = data.message || "Could not load the terms of use.";
                return;
            }

            if (data.isDefault || !data.version) {
                termsVersion.textContent =
                    "No version saved yet. Below is the starter wording — click Save new version to publish version 1.";
            } else {
                const dateStr = data.updatedAt
                    ? new Date(data.updatedAt).toLocaleDateString()
                    : "";
                termsVersion.textContent =
                    "Current version: " + data.version + (dateStr ? " (saved on " + dateStr + ")" : "");
            }

            termsText.value = data.text;

        } catch (error) {
            termsSaveError.textContent = "Cannot reach the server. Is it running?";
        }

    }

    async function saveOwnerTerms() {

        termsSaveError.textContent = "";
        termsSaveSuccess.textContent = "";

        const text = termsText.value.trim();

        if (text.length < 100) {
            termsSaveError.textContent = "The terms of use are too short.";
            return;
        }

        if (text.length > 12000) {
            termsSaveError.textContent = "The terms of use are too long (12000 characters at most).";
            return;
        }

        saveTermsBtn.disabled = true;

        try {
            const response = await fetch(API_URL + "/api/owner/terms", {
                method: "POST",
                headers: authHeaders(),
                body: JSON.stringify({ text: text })
            });

            const data = await response.json();

            if (!response.ok) {
                termsSaveError.textContent = data.message || "Could not save the terms of use.";
                return;
            }

            await Promise.all([loadOwnerTerms(), loadSchools()]);

            termsSaveSuccess.textContent =
                "Version " + data.version + " saved. School administrators will be asked to accept it before they continue.";

        } catch (error) {
            termsSaveError.textContent = "Cannot reach the server. Is it running?";
        } finally {
            saveTermsBtn.disabled = false;
        }

    }

    async function loadOwnerScreen() {

        schoolError.textContent = "";
        schoolNote.textContent = "";
        schoolAddError.textContent = "";
        schoolAddSuccess.textContent = "";
        termsSaveError.textContent = "";
        termsSaveSuccess.textContent = "";

        await Promise.all([loadSchools(), loadOwnerTerms()]);

    }

    if (schoolNameInput && schoolSlugInput) {
        schoolNameInput.addEventListener("input", () => {
            if (!slugTouched) {
                schoolSlugInput.value = toSlug(schoolNameInput.value);
            }
        });

        schoolSlugInput.addEventListener("input", () => {
            slugTouched = schoolSlugInput.value.trim() !== "";
        });
    }

    if (createSchoolBtn) {
        createSchoolBtn.addEventListener("click", createSchool);
    }

    if (saveTermsBtn) {
        saveTermsBtn.addEventListener("click", saveOwnerTerms);
    }

    window.loadOwnerScreen = loadOwnerScreen;
    window.loadTermsScreen = loadTermsScreen;

})();
