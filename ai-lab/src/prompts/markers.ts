/**
 * Section headings that separate the parts of a prompt. Providers see them as
 * plain Markdown headings; the mock provider uses them to find the plan, and
 * tests use them to check that the parts stay separate.
 */
export const RULES_HEADING = '## Rules';
export const FORMAT_HEADING = '## Response format';
export const CATALOG_HEADING = '## Available nodes';
export const CONNECTION_HEADING = '## Connection rules';
export const REQUEST_HEADING = '## User request';
export const ANALYSIS_HEADING = '## Request analysis';
export const PLAN_HEADING = '## Graph plan';
export const CURRENT_GRAPH_HEADING = '## Current graph';
export const REPAIR_HEADING = '## Validation feedback';
export const REPAIR_INSTRUCTIONS_HEADING = '## Repair instructions';
