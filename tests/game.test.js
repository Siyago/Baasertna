import test from "node:test";
import assert from "node:assert/strict";
import {makeDeck,cardPoints,newGame} from "../src/game.js";
test("deck has 54 unique cards",()=>{const d=makeDeck();assert.equal(d.length,54);assert.equal(new Set(d.map(c=>c.id)).size,54)});
test("special card scoring",()=>{assert.equal(cardPoints({rank:"10",suit:"♦"}),3);assert.equal(cardPoints({rank:"2",suit:"♣"}),2);assert.equal(cardPoints({rank:"JOKER",suit:"★"}),10)});
test("game initializes for two players",()=>{const g=newGame(["A","B"]);assert.equal(g.players.length,2);assert.equal(g.table.length,6);assert.equal(g.players[0].hand.length,4)});
