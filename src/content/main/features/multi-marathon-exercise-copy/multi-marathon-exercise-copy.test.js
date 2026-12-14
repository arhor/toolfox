import assert from 'node:assert/strict';
import test from 'node:test';

import { executeCopy, findPreferredSection, parseSourceLessonId, validateExecutionInput } from '#src/content/main/features/multi-marathon-exercise-copy/multi-marathon-exercise-copy.js';

test('parseSourceLessonId should read the current lesson ID when the page is a lesson editor', () => {
    // Given
    const href = 'https://edvibe.com/lesson-editor/marathon/18508/book/129344/lesson/1468983/section/104297035';

    // When
    const lessonId = parseSourceLessonId(href);

    // Then
    assert.equal(lessonId, 1468983);
});

test('validateExecutionInput should reject a destination lesson without a selected section', () => {
    // Given
    const input = {
        selectedExerciseIds: [17],
        destinations: [{ marathonId: 20, lessonId: 21, sectionId: null }]
    };

    // When
    let error;
    try {
        validateExecutionInput(input);
    } catch (caught) {
        error = caught;
    }

    // Then
    assert.equal(error.code, 'DESTINATION_INCOMPLETE');
});

test('findPreferredSection should choose the first preferred section name ignoring case and whitespace', () => {
    // Given
    const sections = [
        { sectionId: 1, name: 'Ćwiczenia' },
        { sectionId: 2, name: ' Ogłoszenia ' },
        { sectionId: 3, name: 'Ogłoszenie' }
    ];

    // When
    const sectionId = findPreferredSection(sections);

    // Then
    assert.equal(sectionId, 2);
});

test('findPreferredSection should return no selection when neither preferred section exists', () => {
    // Given
    const sections = [{ sectionId: 1, name: 'Ćwiczenia' }];

    // When
    const sectionId = findPreferredSection(sections);

    // Then
    assert.equal(sectionId, null);
});

test('executeCopy should copy to every selected destination and map returned exercise IDs into statistics requests', async () => {
    // Given
    const requests = [];
    const sendRequest = async (controller, method, projectName, value) => {
        requests.push({ controller, method, projectName, value });
        if (method === 'CopyExercises') {
            return { isSuccess: true, value: [{ ExerciseId: 17, NewExerciseId: 117 }] };
        }
        return { isSuccess: true, value: true };
    };

    // When
    const result = await executeCopy({
        sourceLessonId: 10,
        selectedExerciseIds: [17],
        destinations: [
            { marathonId: 20, marathonName: 'Alpha', lessonId: 21, lessonName: 'Lesson A', sectionId: 22, sectionName: 'Section A' },
            { marathonId: 20, marathonName: 'Alpha', lessonId: 31, lessonName: 'Lesson B', sectionId: 32, sectionName: 'Section B' }
        ],
        sendRequest,
        waitFn: async () => {},
        delayMs: 0
    });

    // Then
    assert.deepEqual(result.results.map(({ status }) => status), ['copied', 'copied']);
    assert.deepEqual(requests.filter(({ method }) => method === 'CopyExercises').map(({ value }) => value), [
        { ExercisesId: [17], LessonId: 21, StageSectionId: 22, EnableCopyFiles: true, IsEnableOriginalSort: true },
        { ExercisesId: [17], LessonId: 31, StageSectionId: 32, EnableCopyFiles: true, IsEnableOriginalSort: true }
    ]);
    const statistics = requests.filter(({ method }) => method === 'CopyTemplateStatistic');
    assert.equal(statistics.length, 2);
    assert.deepEqual(statistics[0].value.CopyTemplates[0], {
        Original: { ExerciseId: 17, LessonId: 10 },
        New: { ExerciseId: 117, LessonId: 21, MarathonId: 20 }
    });
});

test('executeCopy should continue to later destinations when one destination fails', async () => {
    // Given
    let copyNumber = 0;
    const sendRequest = async (_controller, method) => {
        if (method === 'CopyExercises') {
            copyNumber += 1;
            if (copyNumber === 1) {
                const error = new Error('Rejected by Edvibe');
                error.code = 'SERVER_REJECTED';
                throw error;
            }
            return { isSuccess: true, value: [{ ExerciseId: 17, NewExerciseId: 117 }] };
        }
        return { isSuccess: true, value: true };
    };

    // When
    const result = await executeCopy({
        sourceLessonId: 10,
        selectedExerciseIds: [17],
        destinations: [
            { marathonId: 20, lessonId: 21, sectionId: 22 },
            { marathonId: 20, lessonId: 31, sectionId: 32 }
        ],
        sendRequest,
        waitFn: async () => {},
        delayMs: 0
    });

    // Then
    assert.deepEqual(result.results.map(({ status }) => status), ['failed', 'copied']);
});
