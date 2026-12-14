import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
    TOOL_GROUPS,
    getPageContextContent,
    getToolDefinition,
    getToolViewModel,
    resolvePageContext
} from '#src/popup/popup-model.js';

describe('resolvePageContext', () => {
    test('should identify supported Edvibe contexts', () => {
        const marathonTab = { id: 12, url: 'https://app.edvibe.com/marathon/456/lessons' };
        const edvibeTab = { id: 13, url: 'https://edvibe.com/profile' };
        const lessonTab = { id: 14, url: 'https://edvibe.com/lesson-editor/marathon/456/book/12/lesson/34/section/56' };

        const marathonContext = resolvePageContext(marathonTab);
        const edvibeContext = resolvePageContext(edvibeTab);
        const lessonContext = resolvePageContext(lessonTab);

        assert.deepEqual(marathonContext, { type: 'marathon', marathonId: '456', tabId: 12 });
        assert.deepEqual(edvibeContext, { type: 'edvibe', tabId: 13 });
        assert.deepEqual(lessonContext, { type: 'lesson', marathonId: '456', lessonId: '34', tabId: 14 });
    });

    test('should identify Telegram Web K without accepting other Telegram apps', () => {
        assert.deepEqual(
            resolvePageContext({ id: 20, url: 'https://web.telegram.org/k/' }),
            { type: 'telegram-web-k', tabId: 20 }
        );
        assert.deepEqual(
            resolvePageContext({ id: 21, url: 'https://web.telegram.org/k/?account=2' }),
            { type: 'telegram-web-k', tabId: 21 }
        );
        assert.deepEqual(
            resolvePageContext({ id: 22, url: 'https://web.telegram.org/a/' }),
            { type: 'unsupported', tabId: 22 }
        );
    });

    test('should reject unavailable and unsupported tabs', () => {
        const tabs = [
            null,
            { id: 1 },
            { id: 2, url: 'not a URL' },
            { id: 3, url: 'https://not-edvibe.com/marathon/456' }
        ];

        const contexts = tabs.map(resolvePageContext);

        assert.deepEqual(contexts, [
            { type: 'unavailable' },
            { type: 'unavailable' },
            { type: 'unsupported', tabId: 2 },
            { type: 'unsupported', tabId: 3 }
        ]);
    });
});

describe('getPageContextContent', () => {
    test('should describe loading, marathon, and Telegram contexts', () => {
        const loadingContent = getPageContextContent({ type: 'loading' });
        const marathonContent = getPageContextContent({ type: 'marathon', marathonId: '42' });
        const telegramContent = getPageContextContent({ type: 'telegram-web-k', tabId: 20 });

        assert.deepEqual(loadingContent, {
            title: 'Проверяем страницу…',
            description: 'Определяем доступные инструменты'
        });
        assert.deepEqual(marathonContent, {
            title: 'Марафон #42',
            description: 'Инструменты марафона доступны'
        });
        assert.deepEqual(telegramContent, {
            title: 'Telegram Web K',
            description: 'Инструменты Telegram доступны для текущего аккаунта'
        });
    });
});

describe('getToolViewModel', () => {
    const cases = [
        {
            toolId: 'marathon-export',
            outcome: 'disabled as unavailable',
            condition: 'outside a marathon',
            state: {
                pageContext: { type: 'edvibe' },
                exportInProgress: false,
                pendingToolId: null
            },
            expected: {
                disabled: true,
                busy: false,
                reason: 'Откройте страницу марафона.'
            }
        },
        {
            toolId: 'marathon-export',
            outcome: 'disabled and busy',
            condition: 'export is in progress',
            state: {
                pageContext: { type: 'marathon' },
                exportInProgress: true,
                pendingToolId: null
            },
            expected: {
                disabled: true,
                busy: true,
                reason: ''
            }
        },
        {
            toolId: 'execution-history',
            outcome: 'disabled but not busy',
            condition: 'export is in progress',
            state: {
                pageContext: { type: 'marathon' },
                exportInProgress: true,
                pendingToolId: null
            },
            expected: {
                disabled: true,
                busy: false,
                reason: 'Дождитесь завершения другого инструмента.'
            }
        },
        {
            toolId: 'execution-history',
            outcome: 'disabled and busy',
            condition: 'it is pending',
            state: {
                pageContext: { type: 'marathon' },
                exportInProgress: false,
                pendingToolId: 'execution-history'
            },
            expected: {
                disabled: true,
                busy: true,
                reason: '',
            }
        },
        {
            toolId: 'telegram-owned-groups',
            outcome: 'enabled',
            condition: 'Telegram Web K is active',
            state: {
                pageContext: { type: 'telegram-web-k' },
                exportInProgress: false,
                pendingToolId: null
            },
            expected: {
                disabled: false,
                busy: false,
                reason: ''
            }
        },
        {
            toolId: 'telegram-owned-groups',
            outcome: 'disabled as unavailable',
            condition: 'an Edvibe page is active',
            state: {
                pageContext: { type: 'edvibe' },
                exportInProgress: false,
                pendingToolId: null
            },
            expected: {
                disabled: true,
                busy: false,
                reason: 'Откройте Telegram Web K.'
            }
        }
    ];

    cases.forEach(({ toolId, outcome, condition, state, expected }) => {
        test(`getToolViewModel should derive ${toolId} as ${outcome} when ${condition}`, () => {
            const tool = getToolDefinition(toolId);
            const viewModel = getToolViewModel(tool, state);

            assert.deepEqual(
                { disabled: viewModel.disabled, busy: viewModel.busy, reason: viewModel.reason },
                expected
            );
        });
    });

    test('multi-marathon exercise copy should be disabled outside lesson editor pages', () => {
        // Given
        const tool = getToolDefinition('multi-marathon-exercise-copy');

        // When
        const viewModel = getToolViewModel(tool, {
            pageContext: { type: 'marathon', marathonId: '42', tabId: 7 },
            exportInProgress: false,
            pendingToolId: null
        });

        // Then
        assert.equal(viewModel.disabled, true);
        assert.equal(viewModel.reason, 'Откройте страницу урока.');
    });

    test('multi-marathon exercise copy should be available on lesson editor pages', () => {
        // Given
        const tool = getToolDefinition('multi-marathon-exercise-copy');

        // When
        const viewModel = getToolViewModel(tool, {
            pageContext: { type: 'lesson', lessonId: '34', marathonId: '42', tabId: 7 },
            exportInProgress: false,
            pendingToolId: null
        });

        // Then
        assert.equal(viewModel.disabled, false);
        assert.equal(viewModel.command, 'OPEN_MULTI_MARATHON_EXERCISE_COPY');
    });
});

describe('getToolDefinition', () => {
    const cases =
        TOOL_GROUPS
            .flatMap((group) => group.tools)
            .map((tool) => ({ toolId: tool.id, expectedTitle: tool.title }))
            .concat([{ toolId: 'unknown-tool', expectedTitle: undefined }]);

    cases.forEach(({ toolId, expectedTitle }) => {
        test(`should resolve ${toolId} tool definition`, () => {
            const tool = getToolDefinition(toolId);
            assert.equal(tool?.title, expectedTitle);
        });
    });
});
