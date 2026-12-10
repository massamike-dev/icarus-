import React from 'react';
import {createRoot} from 'react-dom/client';
import {Memory} from '../../src/memory.jsx';
const root=createRoot(document.getElementById('root'));
window.unmountMemory=()=>root.unmount();
root.render(<Memory request={window.memoryRequest} local={window.memoryLocal}/>);
