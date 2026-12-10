export const CONTEXT_PATH = Object.freeze([
  {
    id: 'intention',
    label: 'User expresses an intention',
    children: [
      {
        id: 'associative-context-engine',
        label: 'Associative context engine',
        children: [
          {
            id: 'hierarchical-retrieval',
            label: 'Hierarchical retrieval and relationship discovery',
            children: [
              {id: 'user-intent-preferences', label: 'User intent and preferences'},
              {id: 'existing-experiences-state', label: 'Existing experiences and state'},
              {id: 'relevant-knowledge-data', label: 'Relevant knowledge and data'},
              {id: 'available-tools-apis-models', label: 'Available tools, APIs and models'},
              {id: 'previous-actions-outcomes', label: 'Previous actions and outcomes'},
              {id: 'potentially-useful-associations', label: 'Potentially useful associations'},
          {id: 'user-provided-source-files', label: 'User-provided source files'}
            ]
          }
        ]
      },
      {id: 'design-build', label: 'AI designs and builds the experience'},
      {id: 'execute-inspect-refine', label: 'Execute, inspect, test and refine'},
      {id: 'persist-update-context', label: 'Persist the experience and update context'}
    ]
  }
]);
