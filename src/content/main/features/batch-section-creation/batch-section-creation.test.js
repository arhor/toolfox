import assert from 'node:assert/strict';
import test from 'node:test';

import {
    buildPreflightPlan,
    createRecordedCreationAdapter,
    validateSectionDefinition
} from '#src/content/main/features/batch-section-creation/batch-section-creation.js';

const emptyRecipe = {
    version: 1,
    reviewedDynamicFields: true,
    steps: [
        { id: 'create', controller: 'Sections', method: 'Add', projectName: 'Books', valueTemplate: {}, capture: { sectionId: 'Value.Id' }, marksSectionCreated: true },
        { id: 'confirm', controller: 'Sections', method: 'Edit', projectName: 'Books', valueTemplate: {} },
        { id: 'block', controller: 'Exercises', method: 'Save', projectName: 'Exercises', forEach: 'blocks', valueTemplate: {} }
    ]
};

test('empty block lists are valid while section names remain required', () => {
    assert.deepEqual(validateSectionDefinition({ name: 'Empty', blocks: [] }).errors, []);
    assert.equal(validateSectionDefinition({ name: '', blocks: [] }).errors[0].code, 'SECTION_NAME_REQUIRED');
});

test('preflight accepts a named section with no blocks', () => {
    const plan = buildPreflightPlan({
        lessons: [{ lessonId: 1, name: 'Lesson 1' }],
        selectedLessonIds: [1],
        definition: { name: 'Empty', blocks: [] },
        inspectionsByLessonId: new Map([[1, { structure: { Value: { Sections: [] } } }]])
    });
    assert.equal(plan.eligible.length, 1);
    assert.deepEqual(plan.blockSummary, []);
});

test('recorded creation omits block requests for an empty section', async () => {
    const adapter = createRecordedCreationAdapter({ recipe: emptyRecipe, requestDelayMs: 0 });
    const calls = [];
    const result = await adapter.createSection({
        marathonId: '1', lesson: { lessonId: 1 }, definition: { name: 'Empty', blocks: [] },
        sendRequest: async (...args) => {
            calls.push(args); return { Value: { Id: 2 } }; 
        },
        wait: async () => {}
    });
    assert.deepEqual(calls.map((call) => call[1]), ['Add', 'Edit']);
    assert.equal(result.captured.sectionId, 2);
});
