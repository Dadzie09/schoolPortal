// SCREENS AND ELEMENTS
const loginScreen = document.getElementById("login-screen");
const dashboardScreen = document.getElementById("dashboard-screen");
const teacherScreen = document.getElementById("teacher-screen");
const parentScreen = document.getElementById("parent-screen");
const superScreen = document.getElementById("super-screen");
const termsScreen = document.getElementById("terms-screen");
const landingScreen = document.getElementById("landing-screen");

const loginError = document.getElementById("login-error");
const loginInfo = document.getElementById("login-info");

const classError = document.getElementById("class-error");
const classList = document.getElementById("class-list");
const emptyMessage = document.getElementById("empty-message");
const subjectError = document.getElementById("subject-error");
const subjectList = document.getElementById("subject-list");
const emptySubjects = document.getElementById("empty-subjects");
const classChecks = document.getElementById("class-checks");

const loginBtn = document.getElementById("login-btn");
const loginTitle = document.getElementById("login-title");
const loginSubtitle = document.getElementById("login-subtitle");

const loginUserInput = document.getElementById("email");
const loginPassInput = document.getElementById("password");

const loginUserLabel = document.getElementById("login-user-label");
const loginPassLabel = document.getElementById("login-pass-label");

const landTitle = document.getElementById("land-title");
const landSub = document.getElementById("land-sub");

const landRoles = document.getElementById("land-roles");
const landFind = document.getElementById("land-find");
const landCode = document.getElementById("land-code");
const landFindError = document.getElementById("land-find-error");
const landMessage = document.getElementById("land-message");

const continueBtn = document.getElementById("continue-btn");

const teacherWelcome = document.getElementById("teacher-welcome");
const parentWelcome = document.getElementById("parent-welcome");


// SETTINGS
const API_URL =
    window.location.protocol === "file:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1"
        ? "http://localhost:3000"
        : window.location.origin;

let loginMode = "staff";

// The school comes from the link (?school=...) or from the last visit in this tab
let LOGIN_SCHOOL =
    new URLSearchParams(window.location.search).get("school") ||
    sessionStorage.getItem("school");

let schoolName = "";


// PHONE NUMBER CLEANING

function cleanPhone(value) {

    let digits = String(value).replace(/\D/g, "");

    if (/^[1-9]\d{8}$/.test(digits)) {
        digits = "0" + digits;
    }

    return /^0\d{9}$/.test(digits) ? digits : "";

}


// SHOW SCREEN FUNCTION
function showScreen(screen) {

    [
        landingScreen,
        loginScreen,
        dashboardScreen,
        teacherScreen,
        parentScreen,
        superScreen,
        termsScreen
    ].forEach((s) => {

        if (s) {
            s.classList.toggle("hidden", s !== screen);
        }

    });

}


// SCHOOL LOOKUP
async function findSchool(code) {

    const response = await fetch(
        API_URL + "/api/schools/lookup?school=" +
        encodeURIComponent(code)
    );

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "School not found.");
    }

    return data.school;
}


// DISPLAY SCHOOL INFORMATION
function getSchoolSignInLink() {
    if (!LOGIN_SCHOOL) {
        return "";
    }
    return window.location.origin !== "null"
        ? window.location.origin + window.location.pathname + "?school=" + encodeURIComponent(LOGIN_SCHOOL)
        : window.location.href.split("?")[0] + "?school=" + encodeURIComponent(LOGIN_SCHOOL);
}

function updateSchoolLinkDisplay() {
    const linkEl = document.getElementById("school-link-text");
    if (linkEl) {
        linkEl.textContent = getSchoolSignInLink();
        linkEl.className = "mt-2 p-3 bg-white border rounded font-mono text-sm text-emerald-950 select-all";
    }
}

function displaySchool(school) {

    schoolName = school.school_name;

    LOGIN_SCHOOL = school.school_slug;

    sessionStorage.setItem("school", school.school_slug);

    landTitle.textContent = schoolName;

    landSub.textContent = "Choose how you sign in.";

    const adminHeaderTitle = document.querySelector("#dashboard-screen header h1");
    if (adminHeaderTitle && schoolName) {
        adminHeaderTitle.textContent = schoolName;
    }

    [
        "land-brand-name",
        "login-school-name",
        "teacher-school-name",
        "parent-school-name",
        "terms-school"
    ].forEach((id) => {
        const el = document.getElementById(id);
        if (el && schoolName) {
            el.textContent = schoolName;
        }
    });

    applySchoolBadge(school.badge_url || null);

    window.SCHOOL_CLASSROOM_ENABLED = Boolean(school.classroom_enabled);
    const teacherClsBtn = document.getElementById("teacher-tab-classroom");
    if (teacherClsBtn) {
        teacherClsBtn.classList.toggle("hidden", !window.SCHOOL_CLASSROOM_ENABLED);
    }
    const parentClsTabs = document.getElementById("parent-view-tabs");
    if (parentClsTabs) {
        parentClsTabs.classList.toggle("hidden", !window.SCHOOL_CLASSROOM_ENABLED);
    }
    const parentClsSection = document.getElementById("parent-classroom-section");
    if (parentClsSection && !window.SCHOOL_CLASSROOM_ENABLED) {
        parentClsSection.classList.add("hidden");
    }

    updateSchoolLinkDisplay();

}

function applySchoolBadge(badgeUrl) {
    const src = badgeUrl || "icons/school-svgrepo-com.svg";

    document.querySelectorAll('img[src="icons/school-svgrepo-com.svg"], img[data-school-badge="true"]').forEach((img) => {
        img.dataset.schoolBadge = "true";
        img.src = src;
        if (badgeUrl) {
            img.classList.add("rounded-md", "object-cover");
        } else {
            img.classList.remove("rounded-md", "object-cover");
        }
    });

    const preview = document.getElementById("admin-badge-preview");
    const resetBtn = document.getElementById("school-badge-reset");
    if (preview) {
        preview.src = src;
    }
    if (resetBtn) {
        resetBtn.classList.toggle("hidden", !badgeUrl);
    }
}

// OPEN LOGIN
function openRoleLogin(role) {

    loginMode = role;

    landMessage.classList.add("hidden");
    landFindError.textContent = "";

    // Parent login needs a school code first
    if (!LOGIN_SCHOOL && role === "parent") {

        landFind.classList.remove("hidden");

        return;
    }


    // Parent login fields
    if (role === "parent") {

        loginTitle.textContent = "Parent or guardian sign in";

        loginSubtitle.textContent =
            "Enter your phone number and PIN.";

        loginUserLabel.textContent = "Phone number";
        loginUserInput.type = "tel";
        loginUserInput.placeholder = "e.g., 0241234567";
        loginUserInput.autocomplete = "tel";

        loginPassLabel.textContent = "PIN";
        loginPassInput.inputMode = "numeric";
        loginPassInput.placeholder = "Enter your PIN";

    }


    // Staff login fields
    else {

        loginTitle.textContent = "Staff sign in";

        loginSubtitle.textContent =
            "Enter your email address and password.";

        loginUserLabel.textContent = "Email";
        loginUserInput.type = "email";
        loginUserInput.placeholder = "eg@mail.com";
        loginUserInput.autocomplete = "username";

        loginPassLabel.textContent = "Password";
        loginPassInput.inputMode = "text";
        loginPassInput.placeholder = "Enter your password";

    }


    // Clear old information
    loginUserInput.value = "";
    loginPassInput.value = "";

    loginError.textContent = "";
    loginInfo.textContent = "";

    showScreen(loginScreen);

}


// ENTER THE APP AFTER SIGN IN (OR AFTER REFRESH)

function enterApp(user, terms) {

    if (user.role === "platform_admin") {

        showScreen(superScreen);

        if (typeof loadOwnerScreen === "function") {
            loadOwnerScreen();
        }

    } else if (user.role === "school_admin") {

        if (terms && typeof loadTermsScreen === "function") {
            showScreen(termsScreen);
            loadTermsScreen(user, terms);
            return;
        }

        showScreen(dashboardScreen);

        // Go back to the tab the admin was on
        const savedTab = sessionStorage.getItem("tab") || "start";

        const tabButtons = Array.from(document.querySelectorAll(".tab"));

        const tabButton =
            tabButtons.find((b) => b.dataset.tab === savedTab) ||
            tabButtons.find((b) => b.dataset.tab === "start");

        if (tabButton) {
            tabButton.click();
        }

    } else if (user.role === "teacher") {

        teacherWelcome.textContent = "Welcome, " + user.name;

        showScreen(teacherScreen);

        // waits for the network, so they exist by the time we get here.
        if (typeof loadTeacherScreen === "function") {
            loadTeacherScreen();
        }

        if (typeof loadAttendanceScreen === "function") {
            loadAttendanceScreen();
        }

        if (window.SCHOOL_CLASSROOM_ENABLED && typeof loadTeacherClassroom === "function") {
            loadTeacherClassroom().then(() => {
                if (sessionStorage.getItem("teacherTab") === "classroom") {
                    const clsBtn = document.getElementById("teacher-tab-classroom");
                    if (clsBtn) clsBtn.click();
                }
            });
        }

        if (typeof loadPolicies === "function") {
            loadPolicies();
        }

        if (typeof loadNotices === "function") {
            loadNotices();
        }

    }  else if (user.role === "parent") {

        parentWelcome.textContent = "Welcome, " + user.name;

        showScreen(parentScreen);

        if (typeof loadNotices === "function") {
            loadNotices();
        }

        if (typeof loadPolicies === "function") {
            loadPolicies();
        }
        if (typeof loadParentScreen === "function") {
            loadParentScreen();
        }

        if (window.SCHOOL_CLASSROOM_ENABLED && typeof loadStudentClassroom === "function") {
            loadStudentClassroom();
        }

    }

}


// SIGN OUT
function signOut() {

    sessionStorage.removeItem("token");
    sessionStorage.removeItem("tab");
    sessionStorage.removeItem("teacherTab");
    sessionStorage.removeItem("parentTab");

    // Reload gives a clean page. The school is remembered,
    // so the landing page shows the school name again.
    window.location.reload();

}

[
    document.querySelector("#dashboard-screen header button"),
    document.getElementById("teacher-logout"),
    document.getElementById("parent-logout"),
    document.getElementById("super-logout"),
    document.getElementById("terms-logout")
].forEach((button) => {

    if (button) {
        button.addEventListener("click", signOut);
    }

});


// PARENT AND STAFF BUTTONS

landRoles.querySelectorAll("[data-role]").forEach((button) => {

    button.addEventListener("click", () => {

        openRoleLogin(button.dataset.role);

    });

});


// SCHOOL CODE CONTINUE BUTTON

continueBtn.addEventListener("click", async () => {

    const code = landCode.value.trim();

    landFindError.textContent = "";

    if (!code) {

        landFindError.textContent =
            "Enter your school code.";

        return;
    }

    continueBtn.disabled = true;
    continueBtn.textContent = "Checking...";

    try {

        const school = await findSchool(code);

        displaySchool(school);

        landFind.classList.add("hidden");
        landMessage.classList.add("hidden");

    } catch (error) {

        landFindError.textContent = error.message;

    } finally {

        continueBtn.disabled = false;
        continueBtn.textContent = "Continue";

    }

});


// STAFF SIGN-IN LINK AT THE TOP

document.getElementById("land-staff-link").addEventListener("click", () => {

    openRoleLogin("staff");

});


// LOGIN BACK BUTTON
document.getElementById("login-back").addEventListener("click", () => {

    loginError.textContent = "";
    loginInfo.textContent = "";

    showScreen(landingScreen);

});


// CHECK SCHOOL LINK WHEN PAGE OPENS
async function checkSchoolLink() {

    if (!LOGIN_SCHOOL) {
        return;
    }

    try {

        const school = await findSchool(LOGIN_SCHOOL);

        displaySchool(school);

    } catch (error) {

        LOGIN_SCHOOL = null;

        sessionStorage.removeItem("school");

        landMessage.textContent =
            "This school link is invalid or the school could not be found.";

        landMessage.classList.remove("hidden");

    }

}


// LOGIN
loginBtn.addEventListener("click", async () => {

    const typed = loginUserInput.value.trim();
    const password = loginPassInput.value;

    const isStaff = loginMode === "staff";

    loginError.textContent = "";
    loginInfo.textContent = "";

    if (!typed || !password) {

        loginError.textContent = isStaff
            ? "Enter your email and password."
            : "Enter your phone number and PIN.";

        return;
    }


    if (!isStaff && !LOGIN_SCHOOL) {

        loginError.textContent =
            "Please open your school's link to sign in.";

        return;
    }


    loginBtn.disabled = true;
    loginBtn.textContent = "Signing in...";


    try {

        let endpoint;
        let body;


        // STAFF LOGIN
        if (isStaff) {

            if (!typed.includes("@")) {

                loginError.textContent =
                    "Enter your email address.";

                return;
            }

            endpoint = "/api/auth/staff-login";

            body = {
                school: LOGIN_SCHOOL || "",
                email: typed,
                password: password
            };

        }

        // PARENT LOGIN
        else {

            const phone = cleanPhone(typed);

            if (!phone) {

                loginError.textContent =
                    "Enter a 10-digit phone number, like 0241234567.";

                return;
            }

            endpoint = "/api/auth/parent-login";

            body = {
                school: LOGIN_SCHOOL,
                phone: phone,
                pin: password
            };

        }


        const response = await fetch(API_URL + endpoint, {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify(body)

        });


        const data = await response.json();


        if (!response.ok) {

            loginError.textContent =
                data.message || "Sign in failed.";

            return;
        }


        sessionStorage.setItem("token", data.token);
        sessionStorage.removeItem("tab");

        loginUserInput.value = "";
        loginPassInput.value = "";

        if (data.school) {
            displaySchool(data.school);
        }

        enterApp(data.user, data.terms);


    } catch (error) {

        loginError.textContent =
            "Cannot reach the server. Is it running?";

    } finally {

        loginBtn.disabled = false;
        loginBtn.textContent = "Sign in";

    }

});


// DASHBOARD TAB NAVIGATION
document.querySelectorAll(".tab").forEach((btn) => {

    btn.addEventListener("click", () => {

        document.querySelectorAll(".tab").forEach((b) => {

            const isActive = b === btn;
            b.classList.toggle("active", isActive);
            b.classList.toggle("bg-emerald-800", isActive);
            b.classList.toggle("text-white", isActive);
            b.classList.toggle("bg-transparent", !isActive);

        });


        document.getElementById("page-title").textContent =
            btn.textContent.trim();

        // Remember the tab so a refresh keeps the admin here
        sessionStorage.setItem("tab", btn.dataset.tab);

        window.scrollTo(0, 0);


        [
            "start", "classes", "subjects", "terms",
            "teachers", "students", "parents", "promotion",
            "announcements", "grading", "results", "fees",
            "policies", "account"
        ].forEach((name) => {

            const section = document.getElementById("tab-" + name);

            if (section) {

                section.classList.toggle(
                    "hidden",
                    btn.dataset.tab !== name
                );

            }

        });

        if (btn.dataset.tab === "start") {
            loadStartTab();
        }

    });

});



// START HERE TAB (CHECKLIST & SCHOOL LINK)
const copySchoolLinkBtn = document.getElementById("copy-school-link-btn");
const schoolLinkNote = document.getElementById("school-link-note");
const startProgress = document.getElementById("start-progress");
const startSteps = document.getElementById("start-steps");
const forgotBtn = document.getElementById("forgot-btn");
const schoolBadgeInput = document.getElementById("school-badge-input");
const schoolBadgeReset = document.getElementById("school-badge-reset");
const schoolBadgeError = document.getElementById("school-badge-error");
const schoolBadgeNote = document.getElementById("school-badge-note");

function resizeBadgeImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Could not read image file."));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error("Invalid image file."));
            img.onload = () => {
                const maxSide = 160;
                const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
                const width = Math.max(1, Math.round(img.width * scale));
                const height = Math.max(1, Math.round(img.height * scale));
                const canvas = document.createElement("canvas");
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, width, height);
                const webp = canvas.toDataURL("image/webp", 0.85);
                if (webp.startsWith("data:image/webp") && webp.length <= 350000) {
                    resolve(webp);
                    return;
                }
                const png = canvas.toDataURL("image/png");
                if (png.length <= 350000) {
                    resolve(png);
                    return;
                }
                resolve(canvas.toDataURL("image/jpeg", 0.85));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

async function saveSchoolBadge(badgeUrl) {
    if (schoolBadgeError) schoolBadgeError.textContent = "";
    if (schoolBadgeNote) schoolBadgeNote.textContent = "";

    const token = sessionStorage.getItem("token");
    if (!token) return;

    try {
        const response = await fetch(API_URL + "/api/auth/school-badge", {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                "Authorization": "Bearer " + token
            },
            body: JSON.stringify({ badgeUrl: badgeUrl })
        });
        const data = await response.json();
        if (!response.ok) {
            if (schoolBadgeError) schoolBadgeError.textContent = data.message || "Could not update badge.";
            return;
        }
        applySchoolBadge(data.badge_url || null);
        if (schoolBadgeNote) schoolBadgeNote.textContent = data.message || "School badge updated.";
    } catch (err) {
        if (schoolBadgeError) schoolBadgeError.textContent = "Cannot reach the server. Is it running?";
    }
}

if (schoolBadgeInput) {
    schoolBadgeInput.addEventListener("change", async () => {
        const file = schoolBadgeInput.files && schoolBadgeInput.files[0];
        schoolBadgeInput.value = "";
        if (!file) return;
        try {
            const dataUrl = await resizeBadgeImage(file);
            await saveSchoolBadge(dataUrl);
        } catch (err) {
            if (schoolBadgeError) schoolBadgeError.textContent = err.message;
        }
    });
}

if (schoolBadgeReset) {
    schoolBadgeReset.addEventListener("click", () => {
        saveSchoolBadge("");
    });
}

if (forgotBtn) {
    forgotBtn.addEventListener("click", () => {
        loginError.textContent = "";
        loginInfo.className = "text-zinc-600 text-sm mt-3";
        loginInfo.textContent = loginMode === "parent"
            ? "Ask your child's school to reset your PIN in the Parents tab."
            : "Ask another administrator at your school (or the platform owner) to reset your password.";
    });
}

if (copySchoolLinkBtn) {
    copySchoolLinkBtn.addEventListener("click", async () => {
        const link = getSchoolSignInLink();
        if (!link) {
            return;
        }
        try {
            await navigator.clipboard.writeText(link);
            if (schoolLinkNote) {
                schoolLinkNote.className = "text-emerald-800 font-medium mt-2";
                schoolLinkNote.textContent = "Link copied! You can paste and send it to teachers and parents.";
            }
        } catch (err) {
            if (schoolLinkNote) {
                schoolLinkNote.className = "text-emerald-800 font-medium mt-2";
                schoolLinkNote.textContent = "Copy the link above and send it to teachers and parents.";
            }
        }
    });
}

const SETUP_STEPS = [
    { key: "classes", tab: "classes", title: "1. Add your classes", desc: "Add every class in your school (e.g. Basic 1, JHS 1)." },
    { key: "subjects", tab: "subjects", title: "2. Add your subjects", desc: "Add the subjects taught and tick which classes take each one." },
    { key: "terms", tab: "terms", title: "3. Set the current term", desc: "Add the academic year and term, and make it the current term." },
    { key: "grading", tab: "grading", title: "4. Check your grading scale", desc: "Set how class and exam scores add up to 100 and how grades are awarded." },
    { key: "teachers", tab: "teachers", title: "5. Add your teachers", desc: "Create teacher logins and assign each teacher their classes and subjects." },
    { key: "students", tab: "students", title: "6. Add your students", desc: "Add students one by one or import them from a CSV file." },
    { key: "parents", tab: "parents", title: "7. Create parent logins", desc: "Generate PINs for parents so they can sign in with their phone numbers." },
    { key: "fees", tab: "fees", title: "8. Set the term's fees", desc: "Set the fee for each class and charge students for the current term." }
];

async function loadStartTab() {
    updateSchoolLinkDisplay();
    if (schoolLinkNote) {
        schoolLinkNote.textContent = "";
    }
    if (!startSteps || !startProgress) {
        return;
    }

    try {
        const response = await fetch(API_URL + "/api/auth/setup-status", {
            headers: { "Authorization": "Bearer " + sessionStorage.getItem("token") }
        });
        const data = await response.json();
        if (!response.ok || !data.steps) {
            return;
        }

        const doneCount = SETUP_STEPS.filter((s) => data.steps[s.key]).length;
        startProgress.className = "font-semibold text-emerald-900 mt-2";
        startProgress.textContent = doneCount === SETUP_STEPS.length
            ? "All " + SETUP_STEPS.length + " setup steps are complete!"
            : doneCount + " of " + SETUP_STEPS.length + " steps completed.";

        startSteps.innerHTML = "";

        SETUP_STEPS.forEach((step) => {
            const done = Boolean(data.steps[step.key]);

            const li = document.createElement("li");
            li.className = "flex items-start gap-3 border rounded p-3 mb-2 bg-white";

            const circle = document.createElement("span");
            circle.className = done
                ? "w-5 h-5 rounded-full flex-[0_0_20px] mt-1 bg-emerald-800 border-2 border-emerald-800"
                : "w-5 h-5 rounded-full flex-[0_0_20px] mt-1 bg-white border-2 border-zinc-300";

            const textWrap = document.createElement("div");

            const title = document.createElement("p");
            title.className = "font-semibold text-zinc-900";
            title.textContent = step.title;

            const desc = document.createElement("p");
            desc.className = "text-sm text-zinc-600";
            desc.textContent = step.desc;

            textWrap.appendChild(title);
            textWrap.appendChild(desc);

            li.appendChild(circle);
            li.appendChild(textWrap);
            startSteps.appendChild(li);
        });
    } catch (err) {
        // Ignore if offline
    }
}

// RESTORE THE SESSION AFTER A REFRESH
async function restoreSession() {

    const token = sessionStorage.getItem("token");

    if (!token) {
        return false;
    }

    try {

        const response = await fetch(API_URL + "/api/auth/me", {
            headers: { "Authorization": "Bearer " + token }
        });

        // Token expired, or the account is no longer active
        if (response.status === 401 || response.status === 403) {

            sessionStorage.removeItem("token");
            sessionStorage.removeItem("tab");

            return false;
        }

        if (!response.ok) {
            return false;
        }

        const data = await response.json();

        if (data.school) {
            displaySchool(data.school);
        }

        enterApp(data.user, data.terms);

        return true;

    } catch (error) {

        landMessage.textContent =
            "Cannot reach the server. Is it running?";

        landMessage.classList.remove("hidden");

        return false;

    }

}


// START THE PORTAL
async function startPortal() {

    // Signed in before? Hide everything while we check, so
    // the landing page does not flash on screen.
    if (sessionStorage.getItem("token")) {

        showScreen(null);

        const restored = await restoreSession();

        if (restored) {
            return;
        }

    }

    showScreen(landingScreen);

    checkSchoolLink();

}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startPortal);
} else {
    startPortal();
}