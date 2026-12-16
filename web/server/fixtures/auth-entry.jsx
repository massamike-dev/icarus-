import React from 'react';
import {createRoot} from 'react-dom/client';
import {Auth} from '../../src/auth.jsx';
createRoot(document.getElementById('root')).render(<Auth onAuth={user => {window.authenticatedUser = user;}}/>);
