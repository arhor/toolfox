import { createFeatureSession } from '#src/content/main/application/feature-session.js';
import { createFeatureError, parseMarathonId } from '#src/content/main/features/batch-workflow-primitives.js';
import { findPreferredSection } from '#src/content/main/features/multi-marathon-exercise-copy/destination-selection.js';
import { MULTI_MARATHON_EXERCISE_COPY_DIALOG_TAG } from '#src/content/main/features/multi-marathon-exercise-copy/multi-marathon-exercise-copy-dialog.js';
import { WINDOW_MESSAGE_TYPES } from '#src/shared/messaging/index.js';
import { wait } from '#src/shared/utils.js';

const OPERATION_TYPE = 'multi-marathon-exercise-copy';

function toPositiveInteger(value) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function parseSourceLessonId(href = '') {
    let url;
    try {
        url = new URL(href);
    } catch (_) {
        return null;
    }
    const match = url.pathname.match(/\/lesson\/(\d+)(?:\/|$)/);
    return match ? toPositiveInteger(match[1]) : null;
}

function toPlainText(value) {
    const source = String(value ?? '').replace(/<br\s*\/?>/gi, ' ');
    if (typeof DOMParser !== 'undefined') {
        const parser = new DOMParser();
        const decoded = parser.parseFromString(source, 'text/html').body.textContent || '';
        return (parser.parseFromString(decoded, 'text/html').body.textContent || '').trim();
    }
    return source
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, '\'')
        .replace(/<[^>]*>/g, '')
        .trim();
}

function normalizeExercise(item, section, index) {
    const exerciseId = toPositiveInteger(item?.Id ?? item?.ExerciseId ?? item?.id);
    if (!exerciseId) {
        return null;
    }
    return Object.freeze({
        exerciseId,
        sectionId: section.id,
        sectionName: section.name,
        number: Number(item?.Number ?? index + 1),
        name: toPlainText(item?.Name || item?.Title || item?.name || ''),
        type: Number(item?.Type ?? item?.ExerciseType ?? 0)
    });
}

async function loadSourceExercises({ sendRequest, lessonId }) {
    const structure = await sendRequest('LessonWsController', 'GetLessonWithId', 'Books', { LessonId: lessonId });
    const lesson = structure?.Value ?? structure?.value;
    if (!Array.isArray(lesson?.Sections)) {
        throw createFeatureError('INVALID_LESSON_RESPONSE', 'The source lesson did not return a valid sections list.');
    }
    const exercises = [];
    const sections = [...lesson.Sections];
    if (lesson.HomeworkSection) {
        sections.push(lesson.HomeworkSection);
    }
    for (const section of sections) {
        const sectionId = toPositiveInteger(section?.Id);
        if (!sectionId) {
            continue;
        }
        const response = await sendRequest('GetExerciseWsController', 'LoadExercises', 'Exercises', {
            IsTeacher: true,
            SectionId: sectionId,
            LessonId: lessonId,
            LessonSection: 0
        });
        const exerciseValue = response?.Value ?? response?.value;
        const parsedExercises = typeof exerciseValue === 'string' ? JSON.parse(exerciseValue) : exerciseValue;
        const items = parsedExercises?.Items;
        if (!Array.isArray(items)) {
            throw createFeatureError('INVALID_EXERCISE_RESPONSE', `Exercises could not be loaded from section "${section.Name || sectionId}".`);
        }
        items.forEach((item, index) => {
            const exercise = normalizeExercise(item, { id: sectionId, name: String(section.Name || '') }, index);
            if (exercise) {
                exercises.push(exercise);
            }
        });
    }
    return Object.freeze({
        lessonName: String(lesson.Name || `Lesson ${lessonId}`),
        exercises: Object.freeze(exercises)
    });
}

function normalizeMarathons(response) {
    const marathons = response?.Value ?? response?.value;
    if (!Array.isArray(marathons)) {
        throw createFeatureError('INVALID_MARATHON_RESPONSE', 'Edvibe did not return a valid marathon list.');
    }
    return Object.freeze(marathons.filter((item) => item?.IsFolder !== true).map((item) => ({
        marathonId: toPositiveInteger(item?.Id),
        name: String(item?.Name || 'Марафон без названия')
    })).filter((item) => item.marathonId));
}

async function loadMarathons({ sendRequest }) {
    const response = await sendRequest('MarathonWsController', 'GetMarathonsForCopy', 'Marathons', {});
    return normalizeMarathons(response);
}

async function loadMarathonLessons({ sendRequest, marathonId }) {
    const response = await sendRequest('MarathonLessonWsController', 'GetMarathonLessons', 'Marathons', { MarathonId: marathonId });
    const lessons = response?.Value ?? response?.value;
    if (!Array.isArray(lessons)) {
        throw createFeatureError('INVALID_LESSON_RESPONSE', 'Edvibe did not return a valid destination lesson list.');
    }
    return Object.freeze(lessons.map((item, index) => ({
        marathonLessonId: toPositiveInteger(item?.MarathonLessonId ?? item?.Id),
        lessonId: toPositiveInteger(item?.LessonId),
        name: String(item?.Name || `Lesson ${index + 1}`)
    })).filter((item) => item.marathonLessonId && item.lessonId));
}

async function loadMarathonLessonSections({ sendRequest, marathonId, marathonLessonId }) {
    const response = await sendRequest('MarathonLessonWsController', 'GetMarathonLessonSections', 'Marathons', {
        MarathonLessonId: marathonLessonId,
        MarathonId: marathonId
    });
    const sections = response?.Value ?? response?.value;
    if (!Array.isArray(sections)) {
        throw createFeatureError('INVALID_SECTION_RESPONSE', 'Edvibe did not return a valid destination section list.');
    }
    return Object.freeze(sections.map((item) => ({
        sectionId: toPositiveInteger(item?.Id),
        name: String(item?.Name || 'Раздел без названия')
    })).filter((item) => item.sectionId));
}

function validateExecutionInput({ selectedExerciseIds, destinations }) {
    const exerciseIds = [...new Set((selectedExerciseIds || []).map(toPositiveInteger).filter(Boolean))];
    const targets = Array.isArray(destinations) ? destinations : [];
    if (!exerciseIds.length) {
        throw createFeatureError('EXERCISES_REQUIRED', 'Select at least one exercise to copy.');
    }
    if (!targets.length) {
        throw createFeatureError('DESTINATIONS_REQUIRED', 'Select at least one destination lesson.');
    }
    const seenLessonIds = new Set();
    let selectedMarathonId = null;
    const normalized = targets.map((target) => {
        const marathonId = toPositiveInteger(target?.marathonId);
        const lessonId = toPositiveInteger(target?.lessonId);
        const sectionId = toPositiveInteger(target?.sectionId);
        if (!marathonId || !lessonId || !sectionId) {
            throw createFeatureError('DESTINATION_INCOMPLETE', 'Выберите раздел назначения для каждого урока.');
        }
        if (selectedMarathonId !== null && selectedMarathonId !== marathonId) {
            throw createFeatureError('MULTIPLE_MARATHONS', 'Выберите уроки назначения из одного марафона.');
        }
        selectedMarathonId = marathonId;
        if (seenLessonIds.has(lessonId)) {
            throw createFeatureError('DUPLICATE_LESSON', 'A destination lesson can only be selected once.');
        }
        seenLessonIds.add(lessonId);
        return Object.freeze({
            marathonId,
            marathonName: String(target.marathonName || `Marathon ${marathonId}`),
            lessonId,
            lessonName: String(target.lessonName || `Lesson ${lessonId}`),
            sectionId,
            sectionName: String(target.sectionName || `Section ${sectionId}`)
        });
    });
    return Object.freeze({ exerciseIds: Object.freeze(exerciseIds), destinations: Object.freeze(normalized) });
}

function responseValue(response) {
    if (response?.IsSuccess === false || response?.isSuccess === false) {
        throw createFeatureError('SERVER_REJECTED', 'Edvibe rejected the copy request.');
    }
    return response?.Value ?? response?.value;
}

async function executeCopy({ sourceLessonId, selectedExerciseIds, destinations, sendRequest, waitFn = wait, delayMs = 300, onProgress }) {
    const normalizedSourceLessonId = toPositiveInteger(sourceLessonId);
    if (!normalizedSourceLessonId) {
        throw createFeatureError('SOURCE_LESSON_REQUIRED', 'The source lesson is invalid.');
    }
    const plan = validateExecutionInput({ selectedExerciseIds, destinations });
    const results = [];
    for (const [index, destination] of plan.destinations.entries()) {
        const result = {
            ...destination,
            status: 'failed',
            copiedCount: 0,
            message: ''
        };
        try {
            const response = await sendRequest('SaveExerciseWsController', 'CopyExercises', 'Exercises', {
                ExercisesId: plan.exerciseIds,
                LessonId: destination.lessonId,
                StageSectionId: destination.sectionId,
                EnableCopyFiles: true,
                IsEnableOriginalSort: true
            });
            const copied = responseValue(response);
            if (!Array.isArray(copied) || copied.length !== plan.exerciseIds.length) {
                throw createFeatureError('INVALID_RESPONSE', 'Edvibe did not confirm every copied exercise.');
            }
            const mappings = copied.map((item) => ({
                originalExerciseId: toPositiveInteger(item?.ExerciseId),
                newExerciseId: toPositiveInteger(item?.NewExerciseId)
            }));
            const requestedIds = new Set(plan.exerciseIds);
            if (mappings.some((item) => !item.originalExerciseId || !item.newExerciseId || !requestedIds.has(item.originalExerciseId))
                || new Set(mappings.map(({ originalExerciseId }) => originalExerciseId)).size !== requestedIds.size) {
                throw createFeatureError('INVALID_RESPONSE', 'Edvibe returned an incomplete exercise copy mapping.');
            }
            result.copiedCount = mappings.length;
            try {
                const statisticResponse = await sendRequest('TemplateStatisticService', 'CopyTemplateStatistic', 'Statistic', {
                    CopyTemplates: mappings.map((item) => ({
                        Original: { ExerciseId: item.originalExerciseId, LessonId: normalizedSourceLessonId },
                        New: { ExerciseId: item.newExerciseId, LessonId: destination.lessonId, MarathonId: destination.marathonId }
                    })),
                    IsMoving: false
                });
                if (responseValue(statisticResponse) !== true) {
                    throw createFeatureError('INVALID_RESPONSE', 'Edvibe did not confirm copying exercise statistics.');
                }
                result.status = 'copied';
                result.message = 'Exercises and statistics copied.';
            } catch (error) {
                result.status = 'copied_with_warnings';
                result.code = error?.code || 'STATISTICS_COPY_FAILED';
                result.message = `Exercises copied, but statistics were not confirmed: ${error?.message || 'Unknown error.'}`;
            }
        } catch (error) {
            result.code = error?.code || 'COPY_FAILED';
            result.message = error?.message || 'Copy failed.';
            result.statisticsWarning = result.copiedCount > 0;
            // Copy calls are independent by destination; continue after a destination error.
        }
        results.push(Object.freeze(result));
        onProgress?.({ current: index + 1, total: plan.destinations.length, destination, results: [...results] });
        if (index < plan.destinations.length - 1 && delayMs > 0) {
            await waitFn(delayMs);
        }
    }
    return Object.freeze({ plan, results: Object.freeze(results) });
}

function formatReport(result) {
    const lines = [`Selected exercises: ${result.plan.exerciseIds.length}`, `Destinations: ${result.results.length}`, ''];
    for (const entry of result.results) {
        lines.push(`[${entry.status}] ${entry.marathonName} → ${entry.lessonName} / ${entry.sectionName}: ${entry.message}`);
    }
    return lines.join('\n');
}

async function executeAndRecord({ input, executeOperation, persistExecution, logger }) {
    const startedAt = new Date().toISOString();
    const result = await executeOperation(input);
    if (typeof persistExecution !== 'function') {
        return result;
    }
    const succeeded = result.results.filter((entry) => entry.status === 'copied').length;
    const warnings = result.results.filter((entry) => entry.status === 'copied_with_warnings').length;
    const failed = result.results.filter((entry) => entry.status === 'failed').length;
    try {
        const history = await persistExecution({
            operationType: OPERATION_TYPE,
            startedAt,
            completedAt: new Date().toISOString(),
            status: failed || warnings ? 'completed_with_failures' : 'completed',
            pageContext: {},
            counts: {
                requested: result.results.length,
                eligible: result.results.length,
                attempted: result.results.length,
                successful: succeeded,
                noOp: 0,
                skipped: 0,
                failed: failed + warnings,
                notAttempted: 0
            },
            results: result.results.map((entry) => ({
                itemId: `${entry.marathonId}:${entry.lessonId}`,
                label: `${entry.marathonName} / ${entry.lessonName}`,
                status: entry.status === 'copied' ? 'success' : 'failed',
                code: entry.code || 'COPY_COMPLETED',
                message: entry.message,
                attempts: 1,
                data: { destination: entry, sourceLessonId: input.sourceLessonId, selectedExerciseIds: result.plan.exerciseIds }
            })),
            message: formatReport(result)
        });
        return { ...result, history };
    } catch (error) {
        logger.log('Multi-marathon exercise copy history persistence failed:', error);
        return { ...result, history: { stored: false, persistenceError: error.message } };
    }
}

function createMultiMarathonExerciseCopyFeature({ sendRequest, getConnectionState, session, createDialog, persistExecution, logger = { log() {} } }) {
    async function open() {
        if (session.isOpen() || !session.activate()) {
            window.alert('Другая операция Toolfox уже выполняется.');
            return;
        }
        const lessonId = parseSourceLessonId(window.location.href);
        if (!lessonId || !parseMarathonId(window.location.href)) {
            session.release();
            window.alert('Полина! Для начала открой урок, из которого хочешь что-то скопировать =)');
            return;
        }
        if (getConnectionState?.()?.ready === false) {
            session.release();
            window.alert('Подключение Edvibe WebSocket ещё не готово.');
            return;
        }
        const dialog = session.ownDialog(createDialog());
        document.body.append(dialog);
        try {
            const [source, marathons] = await Promise.all([
                loadSourceExercises({ sendRequest, lessonId }),
                loadMarathons({ sendRequest })
            ]);
            dialog.configure({
                sourceLessonId: lessonId,
                sourceLessonName: source.lessonName,
                exercises: source.exercises,
                marathons,
                loadLessons: (marathonId) => loadMarathonLessons({ sendRequest, marathonId }),
                loadSections: (marathonId, marathonLessonId) => loadMarathonLessonSections({ sendRequest, marathonId, marathonLessonId }),
                async onExecute(input, onProgress) {
                    const executeOperation = (parameters) => executeCopy({ ...parameters, sendRequest, onProgress });
                    const result = await executeAndRecord({
                        input: { ...input, sourceLessonId: lessonId },
                        executeOperation,
                        persistExecution,
                        logger
                    });
                    logger.log(formatReport(result));
                    return result;
                },
                onClose: () => session.close()
            });
        } catch (error) {
            logger.log('Failed to open multi-marathon exercise copy:', error);
            session.close();
            window.alert(error.message || 'Не удалось загрузить исходные упражнения и марафоны.');
        }
    }
    return Object.freeze({ open });
}

function createMultiMarathonExerciseCopyFeatureV2({ transport, operationGuard, executionHistoryService, logger }) {
    return createMultiMarathonExerciseCopyFeature({
        sendRequest: transport.sendRequest,
        getConnectionState: transport.getConnectionState,
        session: createFeatureSession({ operationGuard, operationName: OPERATION_TYPE }),
        persistExecution: executionHistoryService?.persistTerminal,
        createDialog: () => document.createElement(MULTI_MARATHON_EXERCISE_COPY_DIALOG_TAG),
        logger
    });
}

const multiMarathonExerciseCopyFeatureDefinition = Object.freeze({
    type: WINDOW_MESSAGE_TYPES.OPEN_MULTI_MARATHON_EXERCISE_COPY,
    create(context) {
        const feature = createMultiMarathonExerciseCopyFeatureV2(context);
        return () => feature.open();
    }
});

export {
    OPERATION_TYPE,
    executeCopy,
    formatReport,
    findPreferredSection,
    loadMarathonLessonSections,
    loadMarathonLessons,
    loadMarathons,
    loadSourceExercises,
    multiMarathonExerciseCopyFeatureDefinition,
    parseSourceLessonId,
    validateExecutionInput
};
