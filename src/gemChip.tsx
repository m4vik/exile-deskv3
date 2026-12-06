import React from 'react';
import {CurrencyIcon} from './currencyArt';
import cachedArt from './gemArt.json';
export function Gem({name}:{name:string}){return <span className="gem-chip">{name in cachedArt ? <img alt="" width="21" height="21" src={cachedArt[name as keyof typeof cachedArt]}/> : <CurrencyIcon id={name} size={21}/>}{name}</span>}
