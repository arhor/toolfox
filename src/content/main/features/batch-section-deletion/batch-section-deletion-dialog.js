import { LitElement, html, nothing } from 'lit';

import { batchSectionDeletionDialogStyles } from '#src/content/main/features/batch-section-deletion/batch-section-deletion-dialog.styles.js';
import { componentFoundationStyles, dialogFoundationStyles } from '#src/content/main/styles/foundations.js';
import {
    controlStyles,
    dialogShellStyles,
    fieldStyles,
    noticeStyles
} from '#src/content/main/styles/primitives.js';

const BATCH_SECTION_DELETION_DIALOG_TAG = 'toolfox-batch-section-deletion-dialog';

class BatchSectionDeletionDialog extends LitElement {
    static styles = [
        componentFoundationStyles,
        dialogFoundationStyles,
        dialogShellStyles,
        controlStyles,
        fieldStyles,
        noticeStyles,
        batchSectionDeletionDialogStyles
    ];

    static properties = {
        options: {state: true},
        sectionName: {state: true},
        selectedLessonIds: {state: true},
        plan: {state: true},
        executionId: {state: true},
        busy: {state: true},
        statusMessage: {state: true},
        statusVisible: {state: true},
        resultReport: {state: true},
        resultVisible: {state: true}
    };

    constructor() {
        super();
        this.options = null;
        this.sectionName = '';
        this.selectedLessonIds = new Set();
        this.plan = null;
        this.executionId = null;
        this.busy = false;
        this.statusMessage = '';
        this.statusVisible = false;
        this.resultReport = '';
        this.resultVisible = false;
    }

    configure(options = {}) {
        this.options = options && typeof options === 'object' ? options : {};
        this.selectedLessonIds = new Set();
        this.plan = null;
        this.executionId = null;
        this.resultReport = '';
        this.resultVisible = false;
        return this;
    }

    selectedIds() {
        return [...this.selectedLessonIds];
    }

    setLessonSelected(lessonId, selected) {
        if (this.busy) {
            return;
        }
        const next = new Set(this.selectedLessonIds);
        if (selected) {
            next.add(Number(lessonId));
        } else {
            next.delete(Number(lessonId));
        }
        this.selectedLessonIds = next;
    }

    selectAll() {
        if (this.busy) {
            return;
        }
        this.selectedLessonIds = new Set(
            (this.options?.lessons || []).map((lesson) => Number(lesson.lessonId))
        );
    }

    clearSelection() {
        if (this.busy) {
            return;
        }
        this.selectedLessonIds = new Set();
    }

    setBusy(message) {
        this.busy = true;
        this.showStatus(message);
    }

    clearBusy() {
        this.busy = false;
    }

    async inspect() {
        const selectedLessonIds = this.selectedIds();
        if (!this.sectionName.trim() || selectedLessonIds.length === 0) {
            this.showStatus('Введите название раздела и выберите хотя бы один урок.');
            return;
        }
        this.setBusy('Проверка уроков…');
        try {
            this.plan = await this.options.onInspect({
                sectionName: this.sectionName,
                selectedLessonIds,
                onProgress: ({current, total}) => this.showStatus(`Проверка ${current}/${total}…`)
            });
        } catch (error) {
            this.showStatus(error.message || 'Проверка не выполнена.');
        } finally {
            this.clearBusy();
        }
    }

    async execute() {
        if (!this.plan || this.plan.eligible.length === 0) {
            return;
        }
        this.setBusy('Удаление разделов…');
        try {
            const result = await this.options.onExecute(
                this.plan,
                ({current, total}) => this.showStatus(`Удаление ${current}/${total}…`)
            );
            this.resultReport = String(result.report || '');
            this.resultVisible = true;
            this.executionId = result.history?.stored ? result.history.record?.id || null : null;
            const outcome = result.fatalError
                ? 'Остановлено из-за ошибки операции. Частичные результаты сохранены.'
                : 'Удаление завершено.';
            const history = result.history?.stored
                ? ' Сохранено в истории выполнения.'
                : result.history?.persistenceError
                    ? ' Отчет сохранен, но историю выполнения сохранить не удалось.'
                    : '';
            this.showStatus(`${outcome}${history}`);
        } catch (error) {
            this.showStatus(error.message || 'Удаление не выполнено.');
        } finally {
            this.clearBusy();
        }
    }

    showStatus(message) {
        this.statusMessage = String(message || '');
        this.statusVisible = true;
    }

    close() {
        if (!this.busy) {
            this.options?.onClose?.();
        }
    }

    openHistory() {
        if (this.executionId) {
            this.options?.onOpenHistory?.(this.executionId);
        }
    }

    renderPlanGroup(title, items, formatter) {
        return html`
            <h4>${title}</h4>
            <ul>
                ${items.length
                    ? items.map((item) => html`<li>${formatter(item)}</li>`)
                    : html`<li>Нет</li>`}
            </ul>
        `;
    }

    renderPlan() {
        if (!this.plan) {
            return nothing;
        }
        return html`
            <section class="preflight" data-notice>
                <h3>Предпроверка</h3>
                <dl>
                    <div>
                        <dt>Выбрано</dt>
                        <dd>${this.plan.selectedCount}</dd>
                    </div>
                    <div>
                        <dt>Подходящие</dt>
                        <dd>${this.plan.eligible.length}</dd>
                    </div>
                    <div>
                        <dt>Отклонено</dt>
                        <dd>${this.plan.rejected.length}</dd>
                    </div>
                </dl>
                ${this.renderPlanGroup('Будут удалены', this.plan.eligible, (item) => `#${item.number} ${item.name} → раздел ${item.sectionId}`)}
                ${this.renderPlanGroup('Не будут изменены', this.plan.rejected, (item) => `#${item.number} ${item.name}: ${item.code} — ${item.message}`)}
            </section>
        `;
    }

    render() {
        const lessons = this.options?.lessons || [];
        const canExecute = Boolean(this.plan?.eligible?.length) && !this.resultVisible;
        return html`
            <div class="overlay" data-part="overlay">
                <section class="dialog" data-part="dialog" role="dialog" aria-modal="true" aria-labelledby="title">
                    <header>
                        <div>
                            <h2 id="title">Удалить раздел из уроков</h2>
                            <p>Перед удалением проверяется каждый урок.</p>
                        </div>
                        <button class="icon close" data-control="secondary" type="button" aria-label="Закрыть" ?disabled=${this.busy} @click=${() => this.close()}>
                            ×
                        </button>
                    </header>
                    <main>
                        <label data-field>
                            Точное название раздела
                            <input class="section-name" type="text" autocomplete="off" placeholder="Название раздела" .value=${this.sectionName} ?disabled=${this.busy} @input=${(event) => {
                                this.sectionName = event.currentTarget.value;
                            }}>
                        </label>
                        <div class="toolbar" data-part="actions">
                            <button class="select-all" data-control="secondary" type="button" ?disabled=${this.busy} @click=${this.selectAll}>
                                Выбрать все
                            </button>
                            <button class="clear" data-control="secondary" type="button" ?disabled=${this.busy} @click=${this.clearSelection}>
                                Очистить
                            </button>
                            <span class="selection">
                                Выбрано: ${this.selectedLessonIds.size}
                            </span>
                        </div>
                        <div class="lessons">
                            ${lessons.map((lesson) => html`
                                <label class="lesson">
                                    <input type="checkbox" .value=${String(lesson.lessonId)}
                                        .checked=${this.selectedLessonIds.has(Number(lesson.lessonId))}
                                        ?disabled=${this.busy}
                                        @change=${(event) => this.setLessonSelected(lesson.lessonId, event.currentTarget.checked)}>
                                    <span>#${lesson.number} ${lesson.name}</span>
                                </label>
                            `)}
                        </div>
                        <div class="status" data-notice ?hidden=${!this.statusVisible}>${this.statusMessage}</div>
                        ${this.renderPlan()}
                        <section class="result" ?hidden=${!this.resultVisible}>
                            <label data-field>
                                <span>Отчет</span>
                                <textarea readonly .value=${this.resultReport}></textarea>
                            </label>
                            <div class="result-actions" data-part="actions">
                                <button class="copy" data-control="secondary" type="button" ?disabled=${this.busy} @click=${() => this.options?.onCopy?.(this.resultReport)}>
                                    Скопировать отчет
                                </button>
                                <button class="history" data-control type="button" ?hidden=${!this.executionId} ?disabled=${this.busy} @click=${this.openHistory}>
                                    Открыть в истории
                                </button>
                            </div>
                        </section>
                    </main>
                    <footer data-part="actions">
                        <button class="secondary close" data-control="secondary" type="button" ?disabled=${this.busy} @click=${() => this.close()}>
                            Отмена
                        </button>
                        <button class="inspect" data-control type="button" ?hidden=${this.resultVisible} ?disabled=${this.busy} @click=${this.inspect}>
                            ${this.plan ? 'Повторить предпроверку' : 'Проверить выбранные уроки'}
                        </button>
                        <button class="danger execute" data-control="danger" type="button" ?hidden=${!canExecute} ?disabled=${this.busy} @click=${this.execute}>
                            Подтвердить удаление
                        </button>
                    </footer>
                </section>
            </div>
        `;
    }
}

customElements.define(BATCH_SECTION_DELETION_DIALOG_TAG, BatchSectionDeletionDialog);

export { BATCH_SECTION_DELETION_DIALOG_TAG, BatchSectionDeletionDialog };
