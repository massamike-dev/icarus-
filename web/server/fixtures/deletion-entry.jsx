import React from 'react';
import {createRoot} from 'react-dom/client';
import {DeleteAccount} from '../../src/legal.jsx';
const root=createRoot(document.getElementById('root'));
window.unmountDeletion=()=>root.unmount();
root.render(<DeleteAccount/>);
