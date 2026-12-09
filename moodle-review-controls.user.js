// ==UserScript==
// @name         Moodle Review Controls & Practice Mode
// @namespace    moodle-practice-mode
// @version      2.0.0
// @description  Toggle review details, retry questions locally, and reveal individual solutions.
// @match        *://*/mod/quiz/review.php*
// @match        *://*/*/mod/quiz/review.php*
// @match        *://*/mod/quiz/reviewquestion.php*
// @match        *://*/*/mod/quiz/reviewquestion.php*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(() => {
    'use strict';
    if (!/\/mod\/quiz\/review(?:question)?\.php$/.test(location.pathname)) return;
    if (document.getElementById('mrp-toolbar')) return;

    const questions = [...document.querySelectorAll('.que')];
    if (!questions.length) return;
    const keys = {
        student: 'Student’s answers',
        icons: 'Checkmarks / crosses',
        colors: 'Correctness colors',
        solutions: 'Correct answers (yellow box)',
        feedback: 'Other feedback',
        grades: 'Grades and status',
        history: 'Response history',
    };
    const preset = value => Object.fromEntries(Object.keys(keys).map(k => [k, value]));
    const storageKey = 'moodle-review-controls-v2';
    let practice = true;
    let visibility = preset(false);
    try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
        if (saved && typeof saved.practice === 'boolean') {
            practice = saved.practice;
            for (const key of Object.keys(keys)) {
                if (typeof saved.visibility?.[key] === 'boolean') visibility[key] = saved.visibility[key];
            }
        }
    } catch (_) { /* Storage is optional. */ }
    const save = () => {
        try { sessionStorage.setItem(storageKey, JSON.stringify({ practice, visibility })); }
        catch (_) { /* Storage is optional. */ }
    };
    const qa = (root, selector) => [...root.querySelectorAll(selector)];
    const hide = (element, hidden) => element.classList.toggle('mrp-hidden', hidden);
    const hideAll = (elements, hidden) => elements.forEach(el => hide(el, hidden));
    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    };
    const button = (text, handler) => {
        const b = el('button', 'mrp-button', text);
        b.type = 'button';
        b.addEventListener('click', handler);
        return b;
    };

    // Selectors intentionally target review markup, not the question text.
    const solutionSelector = '.rightanswer, .correctanswer, .correct-response, [data-region="correct-answer"]';
    const feedbackSelector = '.specificfeedback, .generalfeedback, .combinedfeedback, .numpartscorrect, .hint, .im-feedback, .extra-feedback, .answerfeedback, .validationerror, .comment';
    const iconSelector = '.fa-check, .fa-check-circle, .fa-check-circle-o, .fa-remove, .fa-times, .fa-times-circle, .fa-times-circle-o, .fa-xmark, .fa-exclamation, .fa-exclamation-circle, .fa-adjust, .icon.text-success, .icon.text-danger, .icon.text-warning, .feedbackimage, .feedbacktrigger, .feedbackspan, img[src*="grade_"]';
    const gradeClasses = ['correct', 'incorrect', 'partiallycorrect', 'gradedright', 'gradedwrong', 'gradedpartial', 'is-valid', 'is-invalid'];
    const navClasses = [...gradeClasses, 'notanswered', 'complete', 'answersaved', 'invalid'];
    const gradeSelector = gradeClasses.map(c => '.' + c).join(',');
    const tooltipAttributes = ['title', 'aria-label', 'aria-describedby', 'data-original-title', 'data-bs-original-title', 'data-content', 'data-bs-content', 'data-toggle', 'data-bs-toggle', 'data-trigger', 'data-bs-trigger'];
    const captureAttributes = (node, attrs) => attrs.filter(a => node.hasAttribute(a)).map(a => [a, node.getAttribute(a)]);
    const restoreAttributes = (node, attrs, show) => attrs.forEach(([name, value]) => show ? node.setAttribute(name, value) : node.removeAttribute(name));
    const captureClasses = (nodes, classes) => nodes.map(node => ({ node, classes: classes.filter(c => node.classList.contains(c)) }));
    const restoreClasses = (records, show) => records.forEach(({ node, classes }) => classes.forEach(c => node.classList.toggle(c, show)));

    const style = el('style');
    style.textContent = `
        .mrp-hidden { display: none !important; }
        #mrp-toolbar { margin: 0 0 1.25rem; padding: 1rem 1.2rem; border: 1px solid #a5abb2; border-radius: 10px; background: var(--bs-body-bg, var(--body-bg, #fff)); color: var(--bs-body-color, #252b34); box-shadow: 0 2px 8px #00000012; }
        #mrp-toolbar .mrp-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .75rem; }
        #mrp-toolbar h2 { font-size: 1.15rem; font-weight: 700; margin: 0; }
        #mrp-toolbar .mrp-status { font-size: .83rem; opacity: .8; margin: .2rem 0 0; }
        #mrp-toolbar .mrp-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: .65rem 1rem; margin: 1rem 0; }
        #mrp-toolbar label { display: flex; align-items: center; gap: .5rem; margin: 0; cursor: pointer; font-size: .93rem; }
        #mrp-toolbar input[type=checkbox] { width: 1rem; height: 1rem; margin: 0; accent-color: #1765ad; }
        #mrp-toolbar .mrp-actions { display: flex; flex-wrap: wrap; gap: .45rem; }
        .mrp-button { appearance: none; font: inherit; font-size: .85rem; line-height: 1.25; padding: .42rem .7rem; border: 1px solid #84909f; background: transparent; color: inherit; border-radius: 6px; cursor: pointer; }
        .mrp-button:hover { background: #8795a61c; }
        .mrp-button:focus-visible { outline: 2px solid #1765ad; outline-offset: 2px; }
        .mrp-button[aria-pressed=true] { background: #1765ad; color: #fff; border-color: #1765ad; }
        .mrp-question-actions { display: flex; flex-wrap: wrap; gap: .45rem; align-items: center; margin: 0 0 .5rem; }
        .mrp-notice { font-size: .8rem; opacity: .85; }
        .mrp-local-essay { display: block; width: 100%; min-height: 8em; }
        .mrp-nav-neutral .trafficlight { background: transparent !important; background-image: none !important; }
        .mrp-nav-neutral .trafficlight::before, .mrp-nav-neutral .trafficlight::after { display: none !important; }
    `;
    document.head.append(style);

    // Keep original response values separate from practice values. Neither is destroyed.
    function readField(node) {
        if (node.type === 'radio' || node.type === 'checkbox') return node.checked;
        if (node.tagName === 'SELECT') return [...node.options].map(o => o.selected);
        return node.value;
    }
    function writeField(node, value) {
        if (node.type === 'radio' || node.type === 'checkbox') node.checked = value;
        else if (node.tagName === 'SELECT') {
            node.selectedIndex = -1;
            [...node.options].forEach((o, i) => { if (value[i]) o.selected = true; });
        } else node.value = value;
    }
    const emptyField = node => node.type === 'radio' || node.type === 'checkbox' ? false : node.tagName === 'SELECT' ? [...node.options].map(() => false) : '';
    function makeField(node) {
        return {
            node, original: readField(node), draft: emptyField(node),
            disabled: node.disabled, readonly: !!node.readOnly,
            name: node.getAttribute('name'), checkedAttr: node.getAttribute('checked'),
            mode: 'original',
        };
    }
    function setFieldMode(field, mode) {
        const { node } = field;
        if (field.mode === mode) return;
        const isOriginal = mode === 'original';
        const editable = mode === 'practice';
        // Uncheck before changing radio groups so another draft choice is not cleared.
        if (node.type === 'radio') node.checked = false;
        // Separate names keep practice values out of Moodle's answer parameters.
        if (field.name !== null) node.setAttribute('name', editable ? 'mrp_' + field.name : field.name);
        if (node.type === 'radio' || node.type === 'checkbox') {
            if (isOriginal && field.checkedAttr !== null) node.setAttribute('checked', field.checkedAttr);
            else node.removeAttribute('checked');
        }
        node.disabled = isOriginal ? field.disabled : !editable;
        if ('readOnly' in node) node.readOnly = isOriginal ? field.readonly : !editable;
        field.mode = mode;
    }

    // Snapshot original navigation indicators and summary elements.
    const nav = qa(document, '.qnbutton').map(node => ({
        node, attrs: captureAttributes(node, tooltipAttributes),
        classes: captureClasses([node], navClasses),
        status: qa(node, '.trafficlight, .accesshide, .sr-only, .visually-hidden'),
    }));
    const summaries = qa(document, '.quizreviewsummary, .quiz-review-summary, [data-region="quiz-review-summary"], [data-region="attempt-summary"]');

    // Build question models without deleting any original review content.
    const models = questions.filter(q => !q.classList.contains('description')).map(q => {
        const formulation = q.querySelector('.formulation') || q;
        const outcome = q.querySelector('.outcome');
        const solutions = qa(q, solutionSelector);
        const feedback = qa(q, feedbackSelector).filter(n => !n.closest(solutionSelector) && !n.querySelector(solutionSelector));
        // The .feedback wrapper can contain both .rightanswer and other feedback.
        // Classify its children individually rather than hiding the wrapper wholesale.
        if (outcome) {
            const classify = node => {
                if (node.matches('.accesshide, .sr-only, .visually-hidden')) return;
                if (node.matches(solutionSelector)) return;
                if (node.querySelector(solutionSelector)) {
                    [...node.children].forEach(classify);
                } else if (!feedback.includes(node)) feedback.push(node);
            };
            [...outcome.children].forEach(classify);
        }
        const icons = qa(formulation, iconSelector).filter(n => !n.closest('.qtext') || n.closest('.subquestion, .answer, .subq'));
        const colorNodes = [q, ...qa(formulation, gradeSelector)].filter(n => !n.closest('.qtext') || n.matches('input,select,textarea') || n.closest('.subquestion, .answer, .subq'));
        const colors = captureClasses(colorNodes, gradeClasses);
        const fields = qa(formulation, 'input, textarea, select').filter(node => {
            if (node.closest('.qtext') && !node.matches('input[readonly], input[disabled], select[disabled], textarea[readonly], textarea[disabled]')) return false;
            if (node.closest('.im-controls, .feedback, .specificfeedback')) return false;
            if (!node.disabled && !node.readOnly && !node.matches(':disabled')) return false;
            return node.tagName !== 'INPUT' || ['text','number','radio','checkbox','search','email','tel','url'].includes(node.type);
        }).map(makeField);
        const tooltipNodes = [...new Set([...icons, ...colorNodes, ...fields.map(f => f.node), ...qa(formulation, '.feedbacktrigger, .feedbackspan, [data-content], [data-bs-content]')])].filter(n => n !== q && (!n.closest('.qtext') || n.matches('input,select,textarea') || n.closest('.subquestion, .answer, .subq')));
        const tooltips = tooltipNodes.map(node => ({ node, attrs: captureAttributes(node, tooltipAttributes.filter(a => !['aria-describedby', 'aria-label'].includes(a) || icons.includes(node))) }));
        const status = qa(q, '.info .state, .info .grade, .info .mark');
        const history = qa(q, '.history');
        // Rich-text essay review is static HTML; provide a separate draft textarea.
        const essay = q.matches('.essay') ? formulation.querySelector('.answer') : null;
        let essayDraft = null;
        if (essay && !essay.querySelector('textarea, input[type=text]')) {
            essayDraft = el('textarea', 'form-control mrp-local-essay');
            essayDraft.placeholder = 'Write your practice answer here…';
            essayDraft.rows = 7;
            essayDraft.setAttribute('aria-label', 'Practice essay response');
            essay.after(essayDraft);
        }
        const attachments = q.matches('.essay') ? qa(formulation, '.attachments') : [];
        const actions = el('div', 'mrp-question-actions');
        const notice = el('span', 'mrp-notice');
        const model = { q, formulation, outcome, solutions, feedback, icons, colors, fields, tooltips, status, history, essay, essayDraft, attachments, actions, notice, override: null };
        model.reveal = button('Reveal answer', () => {
            model.override = !(model.override ?? (model.solutions.length > 0 && visibility.solutions));
            renderQuestion(model);
        });
        actions.append(model.reveal, notice);
        formulation.before(actions);
        return model;
    });

    function renderQuestion(m) {
        const reveal = m.override ?? (m.solutions.length > 0 && visibility.solutions);
        // No separate answer box? Reveal the available original review instead.
        const fallback = reveal && !m.solutions.length && (m.icons.length || m.feedback.length || m.colors.some(x => x.classes.length));
        const showOriginal = visibility.student || fallback;
        const showIcons = visibility.icons || fallback;
        const showColors = visibility.colors || fallback;
        const showFeedback = visibility.feedback || fallback;
        const mode = showOriginal ? 'original' : practice ? 'practice' : 'blank';
        const changing = m.fields.filter(field => field.mode !== mode);
        // Snapshot and reconfigure the whole radio group before restoring values.
        changing.forEach(field => { if (field.mode === 'practice') field.draft = readField(field.node); });
        changing.forEach(field => setFieldMode(field, mode));
        changing.forEach(field => writeField(field.node, mode === 'original' ? field.original : mode === 'practice' ? field.draft : emptyField(field.node))); 
        if (m.essayDraft) {
            hide(m.essay, !showOriginal);
            hide(m.essayDraft, mode !== 'practice');
        }
        hideAll(m.attachments, !showOriginal);
        hideAll(m.icons, !showIcons);
        restoreClasses(m.colors, showColors);
        m.tooltips.forEach(({ node, attrs }) => restoreAttributes(node, attrs, showIcons && (showFeedback || reveal)));
        hideAll(m.feedback, !showFeedback);
        hideAll(m.solutions, !reveal);
        // Keep wrappers visible when they contain a revealed solution; hide empty yellow boxes.
        if (m.outcome) {
            const hasVisible = (reveal && m.solutions.some(n => m.outcome.contains(n))) || (showFeedback && m.feedback.some(n => m.outcome.contains(n)));
            hide(m.outcome, !hasVisible);
        }
        hideAll(m.status, !visibility.grades);
        hideAll(m.history, !visibility.history);
        const hasSolution = m.solutions.length > 0;
        const hasFallback = m.icons.length || m.feedback.length || m.colors.some(x => x.classes.length);
        m.reveal.disabled = !hasSolution && !hasFallback;
        m.reveal.textContent = m.reveal.disabled ? 'No solution available' : hasSolution ? (reveal ? 'Hide answer' : 'Reveal answer') : (reveal ? 'Hide original feedback' : 'Reveal original feedback');
        m.reveal.setAttribute('aria-pressed', String(reveal && !m.reveal.disabled));
        m.notice.textContent = fallback ? 'Original attempt feedback; not a grade for your practice answer.' : practice && showOriginal ? 'Showing your submitted response; practice draft preserved.' : practice && (showIcons || showColors) ? 'Indicators belong to the original attempt.' : '';
    }

    // Top-of-page controls.
    const toolbar = el('section');
    toolbar.id = 'mrp-toolbar';
    toolbar.setAttribute('aria-label', 'Moodle review controls');
    const head = el('div', 'mrp-head');
    const heading = el('div');
    const statusText = el('p', 'mrp-status');
    heading.append(el('h2', '', 'Moodle Review Controls'), statusText);
    const practiceButton = button('', () => {
        practice = !practice;
        visibility = preset(!practice);
        clearOverrides();
        render();
    });
    head.append(heading, practiceButton);
    const options = el('div', 'mrp-options');
    const toggles = {};
    for (const [key, label] of Object.entries(keys)) {
        const wrapper = el('label');
        const input = el('input');
        input.type = 'checkbox';
        input.addEventListener('change', () => {
            visibility[key] = input.checked;
            if (key === 'solutions') clearOverrides();
            render();
        });
        wrapper.append(input, document.createTextNode(label));
        options.append(wrapper);
        toggles[key] = input;
    }
    function clearOverrides() { models.forEach(m => { m.override = null; }); }
    const actions = el('div', 'mrp-actions');
    actions.append(
        button('Show all', () => { visibility = preset(true); clearOverrides(); render(); }),
        button('Hide all', () => { visibility = preset(false); clearOverrides(); render(); }),
        button('Reveal all answers', () => { visibility.solutions = true; models.forEach(m => { m.override = true; }); render(); }),
        button('Hide all answers', () => { visibility.solutions = false; clearOverrides(); render(); }),
        button('Reset practice', () => {
            if (!confirm('Clear all practice answers on this page?')) return;
            models.forEach(m => {
                m.fields.forEach(field => {
                    field.draft = emptyField(field.node);
                    if (field.mode === 'practice') writeField(field.node, field.draft);
                });
                if (m.essayDraft) m.essayDraft.value = '';
            });
            practice = true;
            visibility = preset(false);
            clearOverrides();
            render();
        })
    );
    toolbar.append(head, options, actions);
    const main = document.querySelector('#region-main');
    if (main && main.contains(questions[0])) main.prepend(toolbar);
    else questions[0].before(toolbar);

    function render() {
        practiceButton.textContent = practice ? 'Practice mode: ON' : 'Practice mode: OFF';
        practiceButton.setAttribute('aria-pressed', String(practice));
        statusText.textContent = practice ? 'Local practice only. Your submitted Moodle attempt is unchanged.' : 'Review mode. Choose which original details are visible.';
        for (const key of Object.keys(keys)) toggles[key].checked = visibility[key];
        models.forEach(renderQuestion);
        hideAll(summaries, !visibility.grades);
        nav.forEach(({ node, attrs, classes, status }) => {
            const show = visibility.grades;
            restoreClasses(classes, show);
            restoreAttributes(node, attrs, show);
            node.classList.toggle('mrp-nav-neutral', !show);
            hideAll(status, !show);
        });
        save();
    }

    // Prevent practice answers being submitted through a review form.
    document.addEventListener('submit', event => {
        if (practice && event.target instanceof HTMLFormElement && event.target.querySelector('.que')) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, true);
    render();
})();
