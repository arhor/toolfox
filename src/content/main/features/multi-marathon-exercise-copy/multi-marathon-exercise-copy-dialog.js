import { LitElement, html, nothing } from 'lit';

import { findPreferredSection } from '#src/content/main/features/multi-marathon-exercise-copy/destination-selection.js';
import { multiMarathonExerciseCopyDialogStyles } from '#src/content/main/features/multi-marathon-exercise-copy/multi-marathon-exercise-copy-dialog.styles.js';
import { componentFoundationStyles, dialogFoundationStyles } from '#src/content/main/styles/foundations.js';
import { controlStyles, dialogShellStyles, fieldStyles, noticeStyles } from '#src/content/main/styles/primitives.js';

const MULTI_MARATHON_EXERCISE_COPY_DIALOG_TAG = 'toolfox-multi-marathon-exercise-copy-dialog';

class MultiMarathonExerciseCopyDialog extends LitElement {
    static styles = [
        componentFoundationStyles,
        dialogFoundationStyles,
        dialogShellStyles,
        controlStyles,
        fieldStyles,
        noticeStyles,
        multiMarathonExerciseCopyDialogStyles,
    ];

    static properties = {
        options: { state: true },
        selectedExerciseIds: { state: true },
        selectedMarathonId: { state: true },
        lessons: { state: true },
        selectedLessonIds: { state: true },
        destinations: { state: true },
        lessonsLoading: { state: true },
        busy: { state: true },
        status: { state: true },
        completionState: { state: true }
    };

    constructor() {
        super();
        this.options = null;
        this.selectedExerciseIds = new Set();
        this.selectedMarathonId = null;
        this.lessons = [];
        this.selectedLessonIds = new Set();
        this.destinations = new Map();
        this.lessonsLoading = false;
        this.busy = false;
        this.status = '';
        this.completionState = '';
        this.marathonLoadVersion = 0;
        this.lessonLoadVersions = new Map();
    }

    configure(options = {}) {
        this.options = options;
        const exercises = options.exercises || [];
        const preferredSectionId = findPreferredSection(exercises.map((exercise) => ({
            sectionId: exercise.sectionId,
            name: exercise.sectionName
        })));
        this.selectedExerciseIds = new Set(exercises
            .filter((exercise) => exercise.sectionId === preferredSectionId)
            .map((exercise) => exercise.exerciseId));
        this.selectedMarathonId = null;
        this.lessons = [];
        this.selectedLessonIds = new Set();
        this.destinations = new Map();
        this.lessonsLoading = false;
        this.status = '';
        this.completionState = '';
        this.marathonLoadVersion += 1;
        this.lessonLoadVersions.clear();
        return this;
    }

    setExerciseSelected(exerciseId, selected) {
        if (this.busy || this.completionState) {
            return;
        }
        const next = new Set(this.selectedExerciseIds);
        if (selected) {
            next.add(Number(exerciseId));
        } else {
            next.delete(Number(exerciseId));
        }
        this.selectedExerciseIds = next;
    }

    async setMarathon(marathonId) {
        if (this.busy || this.completionState) {
            return;
        }
        const normalizedMarathonId = Number(marathonId) || null;
        const version = ++this.marathonLoadVersion;
        this.selectedMarathonId = normalizedMarathonId;
        this.lessons = [];
        this.selectedLessonIds = new Set();
        this.destinations = new Map();
        this.status = '';
        this.lessonsLoading = Boolean(normalizedMarathonId);
        if (!normalizedMarathonId) {
            return;
        }
        try {
            const lessons = await this.options.loadLessons(normalizedMarathonId);
            if (version !== this.marathonLoadVersion) {
                return;
            }
            this.lessons = lessons;
        } catch (error) {
            if (version !== this.marathonLoadVersion) {
                return;
            }
            this.status = error.message || 'Failed to load lessons.';
        } finally {
            if (version === this.marathonLoadVersion) {
                this.lessonsLoading = false;
            }
        }
    }

    async setLessonSelected(lesson, selected) {
        if (this.busy || this.completionState || !this.selectedMarathonId) {
            return;
        }
        const lessonId = Number(lesson.lessonId);
        const nextIds = new Set(this.selectedLessonIds);
        const nextDestinations = new Map(this.destinations);
        const version = (this.lessonLoadVersions.get(lessonId) || 0) + 1;
        this.lessonLoadVersions.set(lessonId, version);
        if (!selected) {
            nextIds.delete(lessonId);
            nextDestinations.delete(lessonId);
            this.selectedLessonIds = nextIds;
            this.destinations = nextDestinations;
            return;
        }
        if (nextIds.has(lessonId)) {
            return;
        }
        nextIds.add(lessonId);
        nextDestinations.set(lessonId, {
            lesson,
            loading: true,
            sections: [],
            sectionId: null,
            sectionName: ''
        });
        this.selectedLessonIds = nextIds;
        this.destinations = nextDestinations;
        const marathonId = this.selectedMarathonId;
        const marathonVersion = this.marathonLoadVersion;
        try {
            const sections = await this.options.loadSections(marathonId, lesson.marathonLessonId);
            if (version !== this.lessonLoadVersions.get(lessonId)
                || marathonVersion !== this.marathonLoadVersion
                || marathonId !== this.selectedMarathonId) {
                return;
            }
            const latest = new Map(this.destinations);
            const sectionId = findPreferredSection(sections);
            const section = sections.find((item) => item.sectionId === sectionId);
            latest.set(lessonId, {
                lesson,
                loading: false,
                sections,
                sectionId,
                sectionName: section?.name || ''
            });
            this.destinations = latest;
        } catch (error) {
            if (version !== this.lessonLoadVersions.get(lessonId)
                || marathonVersion !== this.marathonLoadVersion
                || marathonId !== this.selectedMarathonId) {
                return;
            }
            const latest = new Map(this.destinations);
            latest.set(lessonId, { ...latest.get(lessonId), loading: false, error: error.message });
            this.destinations = latest;
        }
    }

    setSection(lessonId, sectionId) {
        if (this.busy || this.completionState) {
            return;
        }
        const target = this.destinations.get(Number(lessonId));
        const section = target?.sections.find((item) => item.sectionId === Number(sectionId));
        const next = new Map(this.destinations);
        next.set(Number(lessonId), {
            ...target,
            sectionId: section?.sectionId || null,
            sectionName: section?.name || ''
        });
        this.destinations = next;
    }

    get readyToCopy() {
        return this.selectedExerciseIds.size > 0
            && Boolean(this.selectedMarathonId)
            && this.selectedLessonIds.size > 0
            && !this.lessonsLoading
            && [...this.selectedLessonIds].every((lessonId) => {
                const target = this.destinations.get(lessonId);
                return target && !target.loading && target.sectionId;
            });
    }

    async execute() {
        if (this.busy || this.completionState || !this.readyToCopy) {
            return;
        }
        this.busy = true;
        this.status = 'Copying to selected lessons…';
        this.completionState = '';
        try {
            const marathon = this.options.marathons.find((item) => item.marathonId === this.selectedMarathonId);
            const destinations = [...this.selectedLessonIds].map((lessonId) => {
                const target = this.destinations.get(lessonId);
                return {
                    marathonId: this.selectedMarathonId,
                    marathonName: marathon?.name || `Marathon ${this.selectedMarathonId}`,
                    lessonId,
                    lessonName: target.lesson.name,
                    sectionId: target.sectionId,
                    sectionName: target.sectionName
                };
            });
            const result = await this.options.onExecute({
                selectedExerciseIds: [...this.selectedExerciseIds],
                destinations
            }, ({ current, total, destination }) => {
                this.status = `Copying ${current}/${total}: ${destination.lessonName}…`;
            });
            const succeeded = result.results.length > 0 && result.results.every((entry) => entry.status === 'copied');
            this.completionState = succeeded ? 'success' : 'danger';
            this.status = succeeded
                ? 'Ура! Всё успешно скопировано, можно смотреть реалити дальше =)'
                : 'Упс! Что-то пошло не так... Пора идти к Максу!';
        } catch {
            this.completionState = 'danger';
            this.status = 'Упс! Что-то пошло не так... Пора идти к Максу!';
        } finally {
            this.busy = false;
        }
    }

    close() {
        if (!this.busy) {
            this.options?.onClose?.();
        }
    }

    renderDestination(lessonId) {
        const target = this.destinations.get(lessonId);
        if (!target) {
            return nothing;
        }
        return html`
            <div class="destination-card">
                <h3>${target.lesson.name}</h3>
                ${target.loading
                    ? html`<p>Loading sections…</p>`
                    : nothing}

                ${target.error
                    ? html`<p class="error">${target.error}</p>`
                    : nothing}

                ${!target.loading && target.sections.length ? html`
                    <label>Destination section
                        <select ?disabled=${this.busy || Boolean(this.completionState)} @change=${(event) => this.setSection(lessonId, event.currentTarget.value)}>
                            <option value="" ?selected=${!target.sectionId}>
                                Choose a section
                            </option>
                            ${target.sections.map((section) => html`
                                <option value=${section.sectionId} ?selected=${section.sectionId === target.sectionId}>
                                    ${section.name}
                                </option>
                            `)}
                        </select>
                    </label>
                ` : nothing}
            </div>
        `;
    }

    render() {
        if (!this.options) {
            return nothing;
        }
        const exercises = this.options.exercises || [];
        const marathons = this.options.marathons || [];
        const inputsBlocked = this.busy || Boolean(this.completionState);

        return html`
            <div class="overlay" role="presentation">
                <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="copy-title">
                    <header>
                        <h2 id="copy-title">Copy exercises to lessons</h2>
                        <button class="secondary" ?disabled=${this.busy} @click=${this.close}>Close</button>
                    </header>
                    <p>Source lesson: <strong>${this.options.sourceLessonName}</strong></p>
                    <h3>Select exercises</h3>
                    <div class="exercise-list">
                        ${exercises.length
                            ? exercises.map((exercise) => html`
                                <label class="choice">
                                    <input type="checkbox" 
                                           .checked=${this.selectedExerciseIds.has(exercise.exerciseId)}
                                           ?disabled=${inputsBlocked}
                                           @change=${(event) => this.setExerciseSelected(exercise.exerciseId, event.currentTarget.checked)}>
                                    <span>
                                        ${exercise.name || `Exercise ${exercise.number}`} <small>(${exercise.sectionName}, #${exercise.number})</small>
                                    </span>
                                </label>`)
                            : html`<p>No copyable exercises were found in this lesson.</p>`}
                    </div>
                    <h3>Select destination marathon</h3>
                    <label>Destination marathon
                        <select ?disabled=${inputsBlocked} .value=${String(this.selectedMarathonId || '')} @change=${(event) => this.setMarathon(event.currentTarget.value)}>
                            <option value="">Choose a marathon</option>
                            ${marathons.map((marathon) => html`
                                <option value=${marathon.marathonId}>${marathon.name}</option>
                            `)}
                        </select>
                    </label>

                    ${this.lessonsLoading
                        ? html`<p>Loading lessons…</p>`
                        : nothing}

                    ${this.selectedMarathonId && !this.lessonsLoading
                        ? html`<h3>Select destination lessons</h3>`
                        : nothing}

                    ${this.selectedMarathonId && !this.lessonsLoading ? html`
                        <div class="lesson-list">
                            ${this.lessons.length ? this.lessons.map((lesson) => html`
                                <label class="choice">
                                    <input type="checkbox" .checked=${this.selectedLessonIds.has(lesson.lessonId)} ?disabled=${inputsBlocked} @change=${(event) => this.setLessonSelected(lesson, event.currentTarget.checked)}>
                                    <span>${lesson.name}</span>
                                </label>
                            `) : html`<p>No lessons found in this marathon.</p>`}
                        </div>
                    ` : nothing}

                    ${[...this.selectedLessonIds].map((id) => this.renderDestination(id))}

                    ${this.status
                        ? html`<p data-notice=${this.completionState || nothing} role="status" aria-live="polite">${this.status}</p>`
                        : nothing}

                    <footer>
                        <button class="primary" ?disabled=${inputsBlocked || !this.readyToCopy} @click=${this.execute}>
                            ${this.busy ? 'Copying…' : 'Copy exercises'}
                        </button>
                    </footer>
                </section>
            </div>
        `;
    }
}

if (!customElements.get(MULTI_MARATHON_EXERCISE_COPY_DIALOG_TAG)) {
    customElements.define(MULTI_MARATHON_EXERCISE_COPY_DIALOG_TAG, MultiMarathonExerciseCopyDialog);
}

export { MULTI_MARATHON_EXERCISE_COPY_DIALOG_TAG, MultiMarathonExerciseCopyDialog };
