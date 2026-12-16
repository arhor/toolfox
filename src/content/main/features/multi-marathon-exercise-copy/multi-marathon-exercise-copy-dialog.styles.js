import { css } from 'lit';

const multiMarathonExerciseCopyDialogStyles = css`
    .overlay {
        position: fixed;
        inset: 0;
        z-index: var(--toolfox-z-dialog);
        display: grid;
        place-items: center;
        padding: 20px;
        background: var(--toolfox-overlay);
    }

    .dialog {
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        gap: 12px;
        width: min(760px, 96vw);
        max-height: 92vh;
        overflow: auto;
        padding: 24px;
        border: 1px solid var(--toolfox-border-subtle);
        border-radius: var(--toolfox-radius-dialog);
        background: var(--toolfox-surface);
        color: var(--toolfox-text);
        box-shadow: var(--toolfox-shadow-dialog);
        font: 14px/1.45 var(--toolfox-font-family);
    }

    header, footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
    }

    h2, h3, p {
        margin: 0;
    }

    h2 {
        font-size: 20px;
    }

    h3 {
        margin-top: 6px;
        font-size: 15px;
    }

    .exercise-list, .lesson-list {
        display: grid;
        flex-shrink: 0;
        gap: 6px;
        max-height: 180px;
        overflow: auto;
        padding: 10px;
        border: 1px solid var(--toolfox-border);
        border-radius: var(--toolfox-radius-control);
    }

    .choice {
        display: flex;
        align-items: flex-start;
        gap: 9px;
        padding: 4px;
        cursor: pointer;
    }

    .choice input {
        margin-top: 3px;
    }

    small {
        color: var(--toolfox-text-muted);
    }

    .destination-card { 
        display: grid;
        gap: 10px;
        padding: 14px;
        border: 1px solid var(--toolfox-border);
        border-radius: var(--toolfox-radius-control);
    }

    .destination-card label {
        display: grid;
        gap: 5px;
        font-weight: 600;
    }

    select {
        box-sizing: border-box;
        width: 100%;
        min-height: 38px;
        padding: 6px 9px;
        border: 1px solid var(--toolfox-border);
        border-radius: var(--toolfox-radius-control);
        background: var(--toolfox-surface);
        color: inherit;
        font: inherit;
    }

    button {
        min-height: 38px;
        padding: 7px 14px;
        border: 0;
        border-radius: 6px;
        font: inherit;
        font-weight: 600;
        cursor: pointer;
    }

    button.primary {
        background: var(--toolfox-primary);
        color: var(--toolfox-surface);
    }

    button.secondary {
        background: var(--toolfox-surface-app);
        color: var(--toolfox-text);
    }

    button:disabled, select:disabled {
        opacity: .55;
        cursor: not-allowed;
    }

    .error {
        color: var(--toolfox-danger);
    }

    @media (max-width: 560px) {
        .overlay {
            padding: 8px;
        }

        .dialog {
            width: 100%;
            max-height: 96vh;
            padding: 16px;
        }
    }
`;

export { multiMarathonExerciseCopyDialogStyles };
